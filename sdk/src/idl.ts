// Generated from idl/stokvel.json by scripts/sync-idl.mjs.
// Run `npm run gen:idl` in sdk/ after changing the IDL. Do not edit by hand.
import type { Idl } from "@coral-xyz/anchor";

export const STOKVEL_IDL = {
  "version": "0.1.0",
  "name": "stokvel",
  "instructions": [
    {
      "name": "createStokvel",
      "accounts": [
        {
          "name": "authority",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "mint",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "creatorMember",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "vault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "tokenProgram",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "id",
          "type": "u64"
        },
        {
          "name": "kind",
          "type": {
            "defined": "StokvelKind"
          }
        },
        {
          "name": "contribution",
          "type": "u64"
        },
        {
          "name": "periodSecs",
          "type": "i64"
        },
        {
          "name": "approvalsRequired",
          "type": "u8"
        },
        {
          "name": "unlockTs",
          "type": "i64"
        }
      ]
    },
    {
      "name": "addMember",
      "accounts": [
        {
          "name": "authority",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "newMember",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "member",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "sealRoster",
      "accounts": [
        {
          "name": "authority",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "contribute",
      "accounts": [
        {
          "name": "wallet",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "member",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "vault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "memberTokenAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "tokenProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": []
    },
    {
      "name": "proposeClaim",
      "accounts": [
        {
          "name": "proposer",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "proposerMember",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "vault",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "claim",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "claimId",
          "type": "u64"
        },
        {
          "name": "beneficiary",
          "type": "publicKey"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "approveClaim",
      "accounts": [
        {
          "name": "wallet",
          "isMut": true,
          "isSigner": true
        },
        {
          "name": "approverMember",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "stokvel",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "claim",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "approval",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "systemProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "claimId",
          "type": "u64"
        }
      ]
    },
    {
      "name": "executePayout",
      "accounts": [
        {
          "name": "executor",
          "isMut": false,
          "isSigner": true
        },
        {
          "name": "stokvel",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "claim",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "vault",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "beneficiaryTokenAccount",
          "isMut": true,
          "isSigner": false
        },
        {
          "name": "beneficiaryMember",
          "isMut": false,
          "isSigner": false
        },
        {
          "name": "tokenProgram",
          "isMut": false,
          "isSigner": false
        }
      ],
      "args": [
        {
          "name": "claimId",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "Stokvel",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "publicKey"
          },
          {
            "name": "mint",
            "type": "publicKey"
          },
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "kind",
            "type": {
              "defined": "StokvelKind"
            }
          },
          {
            "name": "contribution",
            "type": "u64"
          },
          {
            "name": "periodSecs",
            "type": "i64"
          },
          {
            "name": "approvalsRequired",
            "type": "u8"
          },
          {
            "name": "unlockTs",
            "type": "i64"
          },
          {
            "name": "memberCount",
            "type": "u8"
          },
          {
            "name": "cycle",
            "type": "u32"
          },
          {
            "name": "cycleContributions",
            "type": "u8"
          },
          {
            "name": "claimCount",
            "type": "u32"
          },
          {
            "name": "sealed",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "Member",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "stokvel",
            "type": "publicKey"
          },
          {
            "name": "wallet",
            "type": "publicKey"
          },
          {
            "name": "role",
            "type": {
              "defined": "Role"
            }
          },
          {
            "name": "index",
            "type": "u8"
          },
          {
            "name": "cyclesPaid",
            "type": "u32"
          },
          {
            "name": "lastContributedCycle",
            "type": "u32"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "Claim",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "stokvel",
            "type": "publicKey"
          },
          {
            "name": "claimId",
            "type": "u64"
          },
          {
            "name": "beneficiary",
            "type": "publicKey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "approvals",
            "type": "u8"
          },
          {
            "name": "executed",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "Approval",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "claim",
            "type": "publicKey"
          },
          {
            "name": "member",
            "type": "publicKey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ],
  "types": [
    {
      "name": "StokvelKind",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Rotating"
          },
          {
            "name": "Burial"
          },
          {
            "name": "Savings"
          }
        ]
      }
    },
    {
      "name": "Role",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Member"
          },
          {
            "name": "Treasurer"
          }
        ]
      }
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "InvalidPolicy",
      "msg": "Invalid policy values"
    },
    {
      "code": 6001,
      "name": "RosterSealed",
      "msg": "Roster is sealed"
    },
    {
      "code": 6002,
      "name": "RosterFull",
      "msg": "Roster is full"
    },
    {
      "code": 6003,
      "name": "RosterNotSealed",
      "msg": "Roster is not sealed"
    },
    {
      "code": 6004,
      "name": "RosterTooSmall",
      "msg": "Roster needs at least two members"
    },
    {
      "code": 6005,
      "name": "AlreadyMember",
      "msg": "Wallet is already a member"
    },
    {
      "code": 6006,
      "name": "Unauthorized",
      "msg": "Caller is not a member of this stokvel"
    },
    {
      "code": 6007,
      "name": "AlreadyContributed",
      "msg": "Member has already contributed this cycle"
    },
    {
      "code": 6008,
      "name": "CycleIncomplete",
      "msg": "Not every member has contributed this cycle"
    },
    {
      "code": 6009,
      "name": "InvalidAmount",
      "msg": "Invalid claim amount"
    },
    {
      "code": 6010,
      "name": "WrongAmount",
      "msg": "Rotating payout must equal one cycle's pot"
    },
    {
      "code": 6011,
      "name": "ClaimExecuted",
      "msg": "Claim has already been executed"
    },
    {
      "code": 6012,
      "name": "InvalidClaim",
      "msg": "Claim does not belong to this stokvel"
    },
    {
      "code": 6013,
      "name": "InsufficientApprovals",
      "msg": "Not enough member approvals"
    },
    {
      "code": 6014,
      "name": "BeneficiaryMismatch",
      "msg": "Beneficiary does not match the claim"
    },
    {
      "code": 6015,
      "name": "OutOfTurn",
      "msg": "It is not this member's turn"
    },
    {
      "code": 6016,
      "name": "MintMismatch",
      "msg": "Token mint does not match"
    },
    {
      "code": 6017,
      "name": "InvalidVault",
      "msg": "Invalid vault"
    },
    {
      "code": 6018,
      "name": "InsufficientVault",
      "msg": "Vault balance is too low"
    },
    {
      "code": 6019,
      "name": "SavingsLocked",
      "msg": "Savings pot is still locked"
    },
    {
      "code": 6020,
      "name": "MathOverflow",
      "msg": "Arithmetic overflow"
    }
  ]
} as unknown as Idl;
