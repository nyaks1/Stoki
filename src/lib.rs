use anchor_lang::prelude::*;
use anchor_lang::AccountDeserialize;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU"); // do not replace this

#[program]
pub mod stokvel {
    use super::*;

    pub fn create_stokvel(
        ctx: Context<CreateStokvel>,
        id: u64,
        kind: StokvelKind,
        contribution: u64,
        period_secs: i64,
        approvals_required: u8,
        unlock_ts: i64,
    ) -> Result<()> {
        require!(contribution > 0, StokvelError::InvalidPolicy);
        require!(period_secs > 0, StokvelError::InvalidPolicy);
        require!(approvals_required >= 1, StokvelError::InvalidPolicy);
        if kind == StokvelKind::Savings {
            require!(
                unlock_ts > Clock::get()?.unix_timestamp,
                StokvelError::InvalidPolicy
            );
        }

        let stokvel_key = ctx.accounts.stokvel.key();
        let authority = ctx.accounts.authority.key();

        let s = &mut ctx.accounts.stokvel;
        s.authority = authority;
        s.mint = ctx.accounts.mint.key();
        s.id = id;
        s.kind = kind;
        s.contribution = contribution;
        s.period_secs = period_secs;
        s.approvals_required = approvals_required;
        s.unlock_ts = unlock_ts;
        s.member_count = 1;
        s.claim_count = 0;
        s.cycle = 0;
        s.cycle_contributions = 0;
        s.sealed = false;
        s.bump = ctx.bumps.stokvel;

        let m = &mut ctx.accounts.creator_member;
        m.stokvel = stokvel_key;
        m.wallet = authority;
        m.role = Role::Treasurer;
        m.index = 0;
        m.cycles_paid = 0;
        m.last_contributed_cycle = u32::MAX; // u32::MAX means "never contributed"
        m.bump = ctx.bumps.creator_member;
        Ok(())
    }

    pub fn add_member(ctx: Context<AddMember>) -> Result<()> {
        let stokvel_key = ctx.accounts.stokvel.key();
        let s = &mut ctx.accounts.stokvel;
        require!(!s.sealed, StokvelError::RosterSealed);
        require!(s.member_count < u8::MAX, StokvelError::RosterFull);
        require!(
            ctx.accounts.new_member.key() != s.authority,
            StokvelError::AlreadyMember
        );

        let m = &mut ctx.accounts.member;
        m.stokvel = stokvel_key;
        m.wallet = ctx.accounts.new_member.key();
        m.role = Role::Member; // role is never caller-chosen
        m.index = s.member_count; // turn order for rotating
        m.cycles_paid = 0;
        m.last_contributed_cycle = u32::MAX;
        m.bump = ctx.bumps.member;
        s.member_count = s
            .member_count
            .checked_add(1)
            .ok_or(StokvelError::MathOverflow)?;
        Ok(())
    }

    /// Freeze the roster so the rotating maths can never shift under a cycle.
    pub fn seal_roster(ctx: Context<SealRoster>) -> Result<()> {
        let s = &mut ctx.accounts.stokvel;
        require!(!s.sealed, StokvelError::RosterSealed);
        require!(s.member_count >= 2, StokvelError::RosterTooSmall);
        s.sealed = true;
        Ok(())
    }

    pub fn contribute(ctx: Context<Contribute>) -> Result<()> {
        let s = &mut ctx.accounts.stokvel;
        require!(s.sealed, StokvelError::RosterNotSealed);

        let m = &mut ctx.accounts.member;
        require!(
            m.last_contributed_cycle != s.cycle,
            StokvelError::AlreadyContributed
        );

        let cpi_accounts = Transfer {
            from: ctx.accounts.member_token_account.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.wallet.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);
        token::transfer(cpi_ctx, s.contribution)?;

        m.cycles_paid = m
            .cycles_paid
            .checked_add(1)
            .ok_or(StokvelError::MathOverflow)?;
        m.last_contributed_cycle = s.cycle;
        s.cycle_contributions = s
            .cycle_contributions
            .checked_add(1)
            .ok_or(StokvelError::MathOverflow)?;
        Ok(())
    }

    pub fn propose_claim(
        ctx: Context<ProposeClaim>,
        claim_id: u64,
        beneficiary: Pubkey,
        amount: u64,
    ) -> Result<()> {
        let s = &mut ctx.accounts.stokvel;
        require!(s.sealed, StokvelError::RosterNotSealed);
        require!(amount > 0, StokvelError::InvalidAmount);
        require!(beneficiary != Pubkey::default(), StokvelError::InvalidAmount);

        let vault_balance = ctx.accounts.vault.amount;
        match s.kind {
            StokvelKind::Rotating => {
                let pot = s
                    .contribution
                    .checked_mul(s.member_count as u64)
                    .ok_or(StokvelError::MathOverflow)?;
                require!(amount == pot, StokvelError::WrongAmount);
            }
            StokvelKind::Burial | StokvelKind::Savings => {
                require!(amount <= vault_balance, StokvelError::InsufficientVault);
            }
        }

        let claim = &mut ctx.accounts.claim;
        claim.stokvel = s.key();
        claim.claim_id = claim_id;
        claim.beneficiary = beneficiary;
        claim.amount = amount;
        claim.approvals = 0;
        claim.executed = false;
        claim.bump = ctx.bumps.claim;

        s.claim_count = s
            .claim_count
            .checked_add(1)
            .ok_or(StokvelError::MathOverflow)?;
        Ok(())
    }

    pub fn approve_claim(ctx: Context<ApproveClaim>, _claim_id: u64) -> Result<()> {
        // The Approval PDA is init'd here, so a second approval by the same
        // member fails on "account already in use".
        let claim = &mut ctx.accounts.claim;
        require!(!claim.executed, StokvelError::ClaimExecuted);

        let approval = &mut ctx.accounts.approval;
        approval.claim = claim.key();
        approval.member = ctx.accounts.wallet.key();
        approval.bump = ctx.bumps.approval;

        claim.approvals = claim
            .approvals
            .checked_add(1)
            .ok_or(StokvelError::MathOverflow)?;
        Ok(())
    }

    /// Permissionless: anyone may call it, but funds only move if the policy passes.
    pub fn execute_payout(ctx: Context<ExecutePayout>, _claim_id: u64) -> Result<()> {
        let stokvel_key = ctx.accounts.stokvel.key();
        let s = &mut ctx.accounts.stokvel;
        let claim = &mut ctx.accounts.claim;

        require!(!claim.executed, StokvelError::ClaimExecuted);
        require!(claim.stokvel == stokvel_key, StokvelError::InvalidClaim);
        require!(
            ctx.accounts.vault.amount >= claim.amount,
            StokvelError::InsufficientVault
        );
        require!(
            ctx.accounts.beneficiary_token_account.mint == s.mint,
            StokvelError::MintMismatch
        );
        require!(
            ctx.accounts.beneficiary_token_account.owner == claim.beneficiary,
            StokvelError::BeneficiaryMismatch
        );

        match s.kind {
            StokvelKind::Rotating => {
                require!(
                    s.cycle_contributions == s.member_count,
                    StokvelError::CycleIncomplete
                );

                let (expected_member, _) = Pubkey::find_program_address(
                    &[b"member", stokvel_key.as_ref(), claim.beneficiary.as_ref()],
                    ctx.program_id,
                );
                require_keys_eq!(
                    ctx.accounts.beneficiary_member.key(),
                    expected_member,
                    StokvelError::BeneficiaryMismatch
                );
                // Manual deserialize: `Account::try_from` cannot borrow a field
                // out of `Context` for 'info.
                require_keys_eq!(
                    *ctx.accounts.beneficiary_member.owner,
                    *ctx.program_id,
                    StokvelError::BeneficiaryMismatch
                );
                let member_data = ctx
                    .accounts
                    .beneficiary_member
                    .try_borrow_data()
                    .map_err(|_| StokvelError::BeneficiaryMismatch)?;
                let bm = Member::try_deserialize(&mut &member_data[..])?;
                let expected_index = (s.cycle % s.member_count as u32) as u8;
                require!(bm.index == expected_index, StokvelError::OutOfTurn);

                s.cycle = s.cycle.checked_add(1).ok_or(StokvelError::MathOverflow)?;
                s.cycle_contributions = 0;
            }
            StokvelKind::Burial => {
                require!(
                    claim.approvals >= s.approvals_required,
                    StokvelError::InsufficientApprovals
                );
            }
            StokvelKind::Savings => {
                require!(
                    Clock::get()?.unix_timestamp >= s.unlock_ts,
                    StokvelError::SavingsLocked
                );
                require!(
                    claim.approvals >= s.approvals_required,
                    StokvelError::InsufficientApprovals
                );
            }
        }

        // Copy out everything the CPI needs so the mutable borrows end here.
        let authority = s.authority;
        let stokvel_id = s.id;
        let stokvel_bump = s.bump;
        let amount = claim.amount;
        claim.executed = true;

        let id_bytes = stokvel_id.to_le_bytes();
        let seeds: &[&[u8]] = &[b"stokvel", authority.as_ref(), &id_bytes, &[stokvel_bump]];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        let cpi_accounts = Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.beneficiary_token_account.to_account_info(),
            authority: ctx.accounts.stokvel.to_account_info(),
        };
        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_accounts,
            signer_seeds,
        );
        token::transfer(cpi_ctx, amount)?;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateStokvel<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = authority, space = 8 + Stokvel::INIT_SPACE,
        seeds = [b"stokvel", authority.key().as_ref(), &id.to_le_bytes()], bump)]
    pub stokvel: Account<'info, Stokvel>,
    #[account(init, payer = authority, space = 8 + Member::INIT_SPACE,
        seeds = [b"member", stokvel.key().as_ref(), authority.key().as_ref()], bump)]
    pub creator_member: Account<'info, Member>,
    #[account(init, payer = authority,
        seeds = [b"vault", stokvel.key().as_ref()], bump,
        token::mint = mint, token::authority = stokvel)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddMember<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority)]
    pub stokvel: Account<'info, Stokvel>,
    /// CHECK: only its public key is used
    pub new_member: UncheckedAccount<'info>,
    #[account(init, payer = authority, space = 8 + Member::INIT_SPACE,
        seeds = [b"member", stokvel.key().as_ref(), new_member.key().as_ref()], bump)]
    pub member: Account<'info, Member>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SealRoster<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority,
        seeds = [b"stokvel", stokvel.authority.as_ref(), &stokvel.id.to_le_bytes()],
        bump = stokvel.bump)]
    pub stokvel: Account<'info, Stokvel>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(mut,
        seeds = [b"stokvel", stokvel.authority.as_ref(), &stokvel.id.to_le_bytes()],
        bump = stokvel.bump)]
    pub stokvel: Account<'info, Stokvel>,
    #[account(mut,
        seeds = [b"member", stokvel.key().as_ref(), wallet.key().as_ref()],
        bump = member.bump,
        constraint = member.wallet == wallet.key() @ StokvelError::Unauthorized)]
    pub member: Account<'info, Member>,
    #[account(mut,
        seeds = [b"vault", stokvel.key().as_ref()], bump,
        constraint = vault.mint == stokvel.mint @ StokvelError::MintMismatch,
        constraint = vault.owner == stokvel.key() @ StokvelError::InvalidVault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut,
        constraint = member_token_account.mint == stokvel.mint @ StokvelError::MintMismatch,
        constraint = member_token_account.owner == wallet.key() @ StokvelError::Unauthorized)]
    pub member_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(claim_id: u64)]
pub struct ProposeClaim<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(
        seeds = [b"member", stokvel.key().as_ref(), proposer.key().as_ref()],
        bump = proposer_member.bump,
        constraint = proposer_member.wallet == proposer.key() @ StokvelError::Unauthorized)]
    pub proposer_member: Account<'info, Member>,
    #[account(mut,
        seeds = [b"stokvel", stokvel.authority.as_ref(), &stokvel.id.to_le_bytes()],
        bump = stokvel.bump)]
    pub stokvel: Account<'info, Stokvel>,
    #[account(seeds = [b"vault", stokvel.key().as_ref()], bump,
        constraint = vault.mint == stokvel.mint @ StokvelError::MintMismatch)]
    pub vault: Account<'info, TokenAccount>,
    #[account(init, payer = proposer, space = 8 + Claim::INIT_SPACE,
        seeds = [b"claim", stokvel.key().as_ref(), &claim_id.to_le_bytes()], bump)]
    pub claim: Account<'info, Claim>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(claim_id: u64)]
pub struct ApproveClaim<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        seeds = [b"member", stokvel.key().as_ref(), wallet.key().as_ref()],
        bump = approver_member.bump,
        constraint = approver_member.wallet == wallet.key() @ StokvelError::Unauthorized)]
    pub approver_member: Account<'info, Member>,
    #[account(
        seeds = [b"stokvel", stokvel.authority.as_ref(), &stokvel.id.to_le_bytes()],
        bump = stokvel.bump)]
    pub stokvel: Account<'info, Stokvel>,
    #[account(mut,
        seeds = [b"claim", stokvel.key().as_ref(), &claim_id.to_le_bytes()],
        bump = claim.bump,
        constraint = claim.stokvel == stokvel.key() @ StokvelError::InvalidClaim)]
    pub claim: Account<'info, Claim>,
    #[account(init, payer = wallet, space = 8 + Approval::INIT_SPACE,
        seeds = [b"approval", claim.key().as_ref(), wallet.key().as_ref()], bump)]
    pub approval: Account<'info, Approval>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(claim_id: u64)]
pub struct ExecutePayout<'info> {
    /// Permissionless caller — the policy decides whether funds move.
    pub executor: Signer<'info>,
    #[account(mut,
        seeds = [b"stokvel", stokvel.authority.as_ref(), &stokvel.id.to_le_bytes()],
        bump = stokvel.bump)]
    pub stokvel: Account<'info, Stokvel>,
    #[account(mut,
        seeds = [b"claim", stokvel.key().as_ref(), &claim_id.to_le_bytes()],
        bump = claim.bump,
        constraint = claim.stokvel == stokvel.key() @ StokvelError::InvalidClaim)]
    pub claim: Account<'info, Claim>,
    #[account(mut,
        seeds = [b"vault", stokvel.key().as_ref()], bump,
        constraint = vault.mint == stokvel.mint @ StokvelError::MintMismatch,
        constraint = vault.owner == stokvel.key() @ StokvelError::InvalidVault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub beneficiary_token_account: Account<'info, TokenAccount>,
    /// CHECK: only read on Rotating payouts, where it must be the beneficiary's Member PDA.
    /// For Burial/Savings the beneficiary may be a non-member, so this is ignored.
    pub beneficiary_member: AccountInfo<'info>,
    pub token_program: Program<'info, Token>,
}

#[account]
#[derive(InitSpace)]
pub struct Stokvel {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    pub kind: StokvelKind,
    pub contribution: u64,
    pub period_secs: i64,
    pub approvals_required: u8,
    pub unlock_ts: i64,
    pub member_count: u8,
    pub cycle: u32,
    pub cycle_contributions: u8,
    pub claim_count: u32,
    pub sealed: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Member {
    pub stokvel: Pubkey,
    pub wallet: Pubkey,
    pub role: Role,
    pub index: u8,
    pub cycles_paid: u32,
    pub last_contributed_cycle: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Claim {
    pub stokvel: Pubkey,
    pub claim_id: u64,
    pub beneficiary: Pubkey,
    pub amount: u64,
    pub approvals: u8,
    pub executed: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Approval {
    pub claim: Pubkey,
    pub member: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace)]
pub enum StokvelKind {
    Rotating,
    Burial,
    Savings,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace)]
pub enum Role {
    Member,
    Treasurer,
}

#[error_code]
pub enum StokvelError {
    #[msg("Invalid policy values")]
    InvalidPolicy,
    #[msg("Roster is sealed")]
    RosterSealed,
    #[msg("Roster is full")]
    RosterFull,
    #[msg("Roster is not sealed")]
    RosterNotSealed,
    #[msg("Roster needs at least two members")]
    RosterTooSmall,
    #[msg("Wallet is already a member")]
    AlreadyMember,
    #[msg("Caller is not a member of this stokvel")]
    Unauthorized,
    #[msg("Member has already contributed this cycle")]
    AlreadyContributed,
    #[msg("Not every member has contributed this cycle")]
    CycleIncomplete,
    #[msg("Invalid claim amount")]
    InvalidAmount,
    #[msg("Rotating payout must equal one cycle's pot")]
    WrongAmount,
    #[msg("Claim has already been executed")]
    ClaimExecuted,
    #[msg("Claim does not belong to this stokvel")]
    InvalidClaim,
    #[msg("Not enough member approvals")]
    InsufficientApprovals,
    #[msg("Beneficiary does not match the claim")]
    BeneficiaryMismatch,
    #[msg("It is not this member's turn")]
    OutOfTurn,
    #[msg("Token mint does not match")]
    MintMismatch,
    #[msg("Invalid vault")]
    InvalidVault,
    #[msg("Vault balance is too low")]
    InsufficientVault,
    #[msg("Savings pot is still locked")]
    SavingsLocked,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}
