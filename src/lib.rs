use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("11111111111111111111111111111111");

pub const MAX_APPROVERS: usize = 16;

#[program]
pub mod stoki {
    use super::*;

    pub fn create_stokvel(
        ctx: Context<CreateStokvel>,
        stokvel_id: u64,
        kind_code: u8,
        contribution_raw: u64,
        period_seconds: i64,
        approvals_required: u8,
        unlock_timestamp: i64,
    ) -> Result<()> {
        require!(kind_code <= 3, StokiError::InvalidPolicyKind);
        require!(contribution_raw > 0, StokiError::InvalidContribution);
        require!(period_seconds > 0, StokiError::InvalidPeriod);

        if kind_code == 1 {
            require!(approvals_required >= 1, StokiError::InvalidQuorum);
        }
        require!(
            (approvals_required as usize) <= MAX_APPROVERS,
            StokiError::QuorumTooLarge
        );

        let clock = Clock::get()?;
        let stokvel = &mut ctx.accounts.stokvel;
        stokvel.creator = ctx.accounts.creator.key();
        stokvel.treasurer = ctx.accounts.creator.key();
        stokvel.mint = ctx.accounts.mint.key();
        stokvel.vault = ctx.accounts.vault.key();
        stokvel.stokvel_id = stokvel_id;
        stokvel.kind_code = kind_code;
        stokvel.contribution_raw = contribution_raw;
        stokvel.period_seconds = period_seconds;
        stokvel.approvals_required = approvals_required;
        stokvel.unlock_timestamp = unlock_timestamp;
        stokvel.created_at = clock.unix_timestamp;
        stokvel.member_count = 1;
        stokvel.active_cycle = 0;
        stokvel.cycle_contributions = 0;
        stokvel.claim_count = 0;
        stokvel.bump = ctx.bumps.stokvel;
        stokvel.vault_bump = ctx.bumps.vault;

        let creator_member = &mut ctx.accounts.creator_member;
        creator_member.stokvel = stokvel.key();
        creator_member.member = ctx.accounts.creator.key();
        creator_member.role = Role::Treasurer as u8;
        creator_member.cycles_paid = 0;
        creator_member.last_paid_cycle = 0;
        creator_member.bump = ctx.bumps.creator_member;

        Ok(())
    }

    pub fn register_member(
        ctx: Context<RegisterMember>,
        _stokvel_id: u64,
        new_member: Pubkey,
    ) -> Result<()> {
        let stokvel = &mut ctx.accounts.stokvel;
        let member_account = &mut ctx.accounts.member_account;

        member_account.stokvel = stokvel.key();
        member_account.member = new_member;
        member_account.role = Role::Member as u8;
        member_account.cycles_paid = 0;
        member_account.last_paid_cycle = 0;
        member_account.bump = ctx.bumps.member_account;

        stokvel.member_count = stokvel
            .member_count
            .checked_add(1)
            .ok_or(StokiError::MathOverflow)?;

        Ok(())
    }

    pub fn contribute(ctx: Context<Contribute>) -> Result<()> {
        let stokvel = &mut ctx.accounts.stokvel;
        let member_account = &mut ctx.accounts.member_account;

        let current_cycle = stokvel.active_cycle;
        require!(
            member_account.last_paid_cycle < current_cycle
                || (current_cycle == 0 && member_account.cycles_paid == 0),
            StokiError::AlreadyContributedThisCycle
        );

        let cpi_accounts = Transfer {
            from: ctx.accounts.member_token_account.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
            authority: ctx.accounts.member.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);
        token::transfer(cpi_ctx, stokvel.contribution_raw)?;

        member_account.cycles_paid = member_account
            .cycles_paid
            .checked_add(1)
            .ok_or(StokiError::MathOverflow)?;
        member_account.last_paid_cycle = current_cycle;

        stokvel.cycle_contributions = stokvel
            .cycle_contributions
            .checked_add(1)
            .ok_or(StokiError::MathOverflow)?;

        Ok(())
    }

    pub fn propose_claim(
        ctx: Context<ProposeClaim>,
        claim_id: u64,
        beneficiary: Pubkey,
        amount_raw: u64,
    ) -> Result<()> {
        require!(amount_raw > 0, StokiError::InvalidAmount);
        require!(beneficiary != Pubkey::default(), StokiError::InvalidBeneficiary);

        let stokvel = &mut ctx.accounts.stokvel;
        let claim = &mut ctx.accounts.claim;

        claim.stokvel = stokvel.key();
        claim.claim_id = claim_id;
        claim.proposer = ctx.accounts.proposer.key();
        claim.beneficiary = beneficiary;
        claim.amount_raw = amount_raw;
        claim.approvers = Vec::new();
        claim.executed = false;
        claim.bump = ctx.bumps.claim;

        stokvel.claim_count = stokvel
            .claim_count
            .checked_add(1)
            .ok_or(StokiError::MathOverflow)?;

        Ok(())
    }

    pub fn approve_claim(ctx: Context<ApproveClaim>, _claim_id: u64) -> Result<()> {
        let claim = &mut ctx.accounts.claim;
        require!(!claim.executed, StokiError::ClaimAlreadyExecuted);

        let approver_key = ctx.accounts.approver.key();
        require!(
            !claim.approvers.contains(&approver_key),
            StokiError::DuplicateApproval
        );
        require!(
            claim.approvers.len() < MAX_APPROVERS,
            StokiError::TooManyApprovers
        );

        claim.approvers.push(approver_key);
        Ok(())
    }

    pub fn execute_payout(ctx: Context<ExecutePayout>, _claim_id: u64) -> Result<()> {
        let stokvel = &mut ctx.accounts.stokvel;
        let claim = &mut ctx.accounts.claim;

        require!(!claim.executed, StokiError::ClaimAlreadyExecuted);
        require!(
            ctx.accounts.beneficiary_token_account.owner == claim.beneficiary,
            StokiError::BeneficiaryMismatch
        );
        require!(
            ctx.accounts.beneficiary_token_account.mint == stokvel.mint,
            StokiError::MintMismatch
        );
        require!(
            ctx.accounts.vault.amount >= claim.amount_raw,
            StokiError::InsufficientVaultBalance
        );

        match stokvel.kind_code {
            // 0 = Rotating: all members must have contributed in current cycle
            0 => {
                require!(
                    stokvel.cycle_contributions >= stokvel.member_count,
                    StokiError::CycleContributionsIncomplete
                );
                stokvel.active_cycle = stokvel
                    .active_cycle
                    .checked_add(1)
                    .ok_or(StokiError::MathOverflow)?;
                stokvel.cycle_contributions = 0;
            }
            // 1 = Burial: requires k-of-n approvals
            1 => {
                let approvals = claim.approvers.len() as u8;
                require!(
                    approvals >= stokvel.approvals_required,
                    StokiError::InsufficientApprovals
                );
            }
            // 2 = Savings, 3 = Grocery: time-locked until unlock_timestamp
            2 | 3 => {
                let clock = Clock::get()?;
                require!(
                    clock.unix_timestamp >= stokvel.unlock_timestamp,
                    StokiError::FundsStillLocked
                );
                let approvals = claim.approvers.len() as u8;
                require!(
                    approvals >= stokvel.approvals_required,
                    StokiError::InsufficientApprovals
                );
            }
            _ => return Err(StokiError::InvalidPolicyKind.into()),
        }

        let stokvel_id_bytes = stokvel.stokvel_id.to_le_bytes();
        let seeds: &[&[u8]] = &[
            b"stokvel",
            stokvel.creator.as_ref(),
            stokvel_id_bytes.as_ref(),
            &[stokvel.bump],
        ];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        let cpi_accounts = Transfer {
            from: ctx.accounts.vault.to_account_info(),
            to: ctx.accounts.beneficiary_token_account.to_account_info(),
            authority: stokvel.to_account_info(),
        };
        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_accounts,
            signer_seeds,
        );
        token::transfer(cpi_ctx, claim.amount_raw)?;

        claim.executed = true;
        Ok(())
    }
}

#[repr(u8)]
pub enum Role {
    Member = 0,
    Treasurer = 1,
}

#[derive(Accounts)]
#[instruction(stokvel_id: u64)]
pub struct CreateStokvel<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,

    #[account(
        init,
        payer = creator,
        space = 8 + StokvelAccount::INIT_SPACE,
        seeds = [b"stokvel", creator.key().as_ref(), stokvel_id.to_le_bytes().as_ref()],
        bump
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    #[account(
        init,
        payer = creator,
        token::mint = mint,
        token::authority = stokvel,
        seeds = [b"vault", stokvel.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = creator,
        space = 8 + MemberAccount::INIT_SPACE,
        seeds = [b"member", stokvel.key().as_ref(), creator.key().as_ref()],
        bump
    )]
    pub creator_member: Account<'info, MemberAccount>,

    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
#[instruction(stokvel_id: u64, new_member: Pubkey)]
pub struct RegisterMember<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [b"stokvel", stokvel.creator.as_ref(), stokvel_id.to_le_bytes().as_ref()],
        bump = stokvel.bump,
        has_one = treasurer @ StokiError::UnauthorizedTreasurer
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    /// CHECK: Verified via `has_one = treasurer` on `stokvel`
    pub treasurer: UncheckedAccount<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + MemberAccount::INIT_SPACE,
        seeds = [b"member", stokvel.key().as_ref(), new_member.as_ref()],
        bump
    )]
    pub member_account: Account<'info, MemberAccount>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    #[account(mut)]
    pub member: Signer<'info>,

    #[account(
        mut,
        seeds = [b"member", stokvel.key().as_ref(), member.key().as_ref()],
        bump = member_account.bump,
        constraint = member_account.member == member.key() @ StokiError::InvalidMember
    )]
    pub member_account: Account<'info, MemberAccount>,

    #[account(
        mut,
        seeds = [b"stokvel", stokvel.creator.as_ref(), stokvel.stokvel_id.to_le_bytes().as_ref()],
        bump = stokvel.bump
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    #[account(
        mut,
        seeds = [b"vault", stokvel.key().as_ref()],
        bump = stokvel.vault_bump,
        constraint = vault.key() == stokvel.vault @ StokiError::InvalidVault
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = member_token_account.owner == member.key() @ StokiError::InvalidTokenOwner,
        constraint = member_token_account.mint == stokvel.mint @ StokiError::MintMismatch
    )]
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
        constraint = proposer_member.member == proposer.key() @ StokiError::InvalidMember
    )]
    pub proposer_member: Account<'info, MemberAccount>,

    #[account(
        mut,
        seeds = [b"stokvel", stokvel.creator.as_ref(), stokvel.stokvel_id.to_le_bytes().as_ref()],
        bump = stokvel.bump
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    #[account(
        init,
        payer = proposer,
        space = 8 + ClaimAccount::INIT_SPACE,
        seeds = [b"claim", stokvel.key().as_ref(), claim_id.to_le_bytes().as_ref()],
        bump
    )]
    pub claim: Account<'info, ClaimAccount>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(claim_id: u64)]
pub struct ApproveClaim<'info> {
    pub approver: Signer<'info>,

    #[account(
        seeds = [b"member", stokvel.key().as_ref(), approver.key().as_ref()],
        bump = approver_member.bump,
        constraint = approver_member.member == approver.key() @ StokiError::InvalidMember
    )]
    pub approver_member: Account<'info, MemberAccount>,

    #[account(
        seeds = [b"stokvel", stokvel.creator.as_ref(), stokvel.stokvel_id.to_le_bytes().as_ref()],
        bump = stokvel.bump
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    #[account(
        mut,
        seeds = [b"claim", stokvel.key().as_ref(), claim_id.to_le_bytes().as_ref()],
        bump = claim.bump,
        constraint = claim.stokvel == stokvel.key() @ StokiError::ClaimStokvelMismatch
    )]
    pub claim: Account<'info, ClaimAccount>,
}

#[derive(Accounts)]
#[instruction(claim_id: u64)]
pub struct ExecutePayout<'info> {
    /// Permissionless caller—policy rules govern whether funds move
    pub executor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"stokvel", stokvel.creator.as_ref(), stokvel.stokvel_id.to_le_bytes().as_ref()],
        bump = stokvel.bump
    )]
    pub stokvel: Account<'info, StokvelAccount>,

    #[account(
        mut,
        seeds = [b"claim", stokvel.key().as_ref(), claim_id.to_le_bytes().as_ref()],
        bump = claim.bump,
        constraint = claim.stokvel == stokvel.key() @ StokiError::ClaimStokvelMismatch
    )]
    pub claim: Account<'info, ClaimAccount>,

    #[account(
        mut,
        seeds = [b"vault", stokvel.key().as_ref()],
        bump = stokvel.vault_bump,
        constraint = vault.key() == stokvel.vault @ StokiError::InvalidVault
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(mut)]
    pub beneficiary_token_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

#[account]
#[derive(InitSpace)]
pub struct StokvelAccount {
    pub creator: Pubkey,
    pub treasurer: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub stokvel_id: u64,
    pub kind_code: u8,
    pub contribution_raw: u64,
    pub period_seconds: i64,
    pub approvals_required: u8,
    pub unlock_timestamp: i64,
    pub created_at: i64,
    pub member_count: u64,
    pub active_cycle: u64,
    pub cycle_contributions: u64,
    pub claim_count: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MemberAccount {
    pub stokvel: Pubkey,
    pub member: Pubkey,
    pub role: u8,
    pub cycles_paid: u64,
    pub last_paid_cycle: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ClaimAccount {
    pub stokvel: Pubkey,
    pub claim_id: u64,
    pub proposer: Pubkey,
    pub beneficiary: Pubkey,
    pub amount_raw: u64,
    #[max_len(16)]
    pub approvers: Vec<Pubkey>,
    pub executed: bool,
    pub bump: u8,
}

#[error_code]
pub enum StokiError {
    #[msg("Invalid stokvel policy kind")]
    InvalidPolicyKind,
    #[msg("Contribution must be greater than zero")]
    InvalidContribution,
    #[msg("Period duration must be positive")]
    InvalidPeriod,
    #[msg("Approval threshold must be at least 1 for burial claims")]
    InvalidQuorum,
    #[msg("Approval threshold exceeds maximum supported approvers")]
    QuorumTooLarge,
    #[msg("Unauthorized treasurer")]
    UnauthorizedTreasurer,
    #[msg("Caller is not a registered stokvel member")]
    InvalidMember,
    #[msg("Member has already contributed for this cycle")]
    AlreadyContributedThisCycle,
    #[msg("Invalid stokvel vault account")]
    InvalidVault,
    #[msg("Token account owner does not match expected wallet")]
    InvalidTokenOwner,
    #[msg("Token mint does not match stokvel mint")]
    MintMismatch,
    #[msg("Claim amount must be greater than zero")]
    InvalidAmount,
    #[msg("Beneficiary cannot be the default pubkey")]
    InvalidBeneficiary,
    #[msg("Claim has already been executed")]
    ClaimAlreadyExecuted,
    #[msg("Member has already approved this claim")]
    DuplicateApproval,
    #[msg("Maximum number of approvers reached")]
    TooManyApprovers,
    #[msg("Beneficiary token account owner does not match claim beneficiary")]
    BeneficiaryMismatch,
    #[msg("Vault balance is lower than claim amount")]
    InsufficientVaultBalance,
    #[msg("Not all members have contributed in the current rotating cycle")]
    CycleContributionsIncomplete,
    #[msg("Required k-of-n member approvals not yet reached")]
    InsufficientApprovals,
    #[msg("Funds are still time-locked under the stokvel policy")]
    FundsStillLocked,
    #[msg("Claim does not belong to this stokvel")]
    ClaimStokvelMismatch,
    #[msg("Arithmetic overflow")]
    MathOverflow,
}