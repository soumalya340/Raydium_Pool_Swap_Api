import * as anchor from "@coral-xyz/anchor";
import {
  TOKEN_PROGRAM_ID,
  createMint,
  getMint,
  getOrCreateAssociatedTokenAccount,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  mintTo,
  NATIVE_MINT,
  createSyncNativeInstruction,
  getAccount,
} from "@solana/spl-token";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { ammConfig, cpSwapProgram } from "./config.js";

let memeMint;

async function createMemeMint() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const user = provider.wallet;

  const sender = user;
  const payer = sender.payer;
  const connection = provider.connection;

  const memeMintKeypair = Keypair.generate();
  // Step 4: CREATE the mint account on-chain!
  memeMint = await createMint(
    provider.connection,
    payer, // Payer
    payer.publicKey, // Temporary mint authority
    null, // No freeze authority
    9, // Decimals
    memeMintKeypair, // Use our keypair
    undefined,
    TOKEN_PROGRAM_ID
  );

  console.log("memeMint address", memeMint.toBase58());
  let mintInfo = await getMint(connection, memeMint);

  console.log("token supply :", mintInfo.supply);

  let mintTokenAccount = await getOrCreateAssociatedTokenAccount(
    provider.connection,
    payer,
    memeMint,
    user.publicKey
  );

  const tokenAmount = 100_000_000 * LAMPORTS_PER_SOL;

  await mintTo(
    provider.connection,
    payer,
    memeMint,
    mintTokenAccount.address,
    payer.publicKey,
    tokenAmount
  );

  mintInfo = await getMint(connection, memeMint);

  console.log(mintInfo.supply);
  // 100

  const tokenAccountInfo = await getAccount(
    connection,
    mintTokenAccount.address
  );

  console.log(tokenAccountInfo.amount);

  return memeMint;
}

async function wrapSol(connection, wallet, amountInSol = 0) {
  const associatedTokenAccount = await getOrCreateAssociatedTokenAccount(
    connection,
    wallet,
    NATIVE_MINT,
    wallet.publicKey
  );
  if (
    amountInSol > 0 &&
    Number(associatedTokenAccount.amount) < 60 * LAMPORTS_PER_SOL
  ) {
    // Single transaction: transfer + sync
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: wallet.publicKey,
        toPubkey: associatedTokenAccount.address,
        lamports: amountInSol * LAMPORTS_PER_SOL,
      }),
      createSyncNativeInstruction(associatedTokenAccount.address)
    );

    await sendAndConfirmTransaction(connection, tx, [wallet]);
  }

  return associatedTokenAccount.address;
}

// Helper function to get target config PDA
export function getTargetConfigPda(program) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId
  );
}

async function getPoolAddress(ammConfig, token0Mint, token1Mint, programId) {
  const POOL_SEED = Buffer.from("pool");
  return PublicKey.findProgramAddress(
    [
      POOL_SEED,
      ammConfig.toBuffer(),
      token0Mint.toBuffer(),
      token1Mint.toBuffer(),
    ],
    programId
  );
}

export async function poolSeedInfo(payer, token0Mint, token1Mint) {
  // Derive Raydium Authority PDA
  const POOL_AUTH_SEED = Buffer.from("vault_and_lp_mint_auth_seed");
  const [raydiumAuthority] = PublicKey.findProgramAddressSync(
    [POOL_AUTH_SEED],
    cpSwapProgram
  );

  // Derive Raydium Pool State PDA
  const POOL_SEED = Buffer.from("pool");
  const [raydiumPoolState] = PublicKey.findProgramAddressSync(
    [
      POOL_SEED,
      ammConfig.toBuffer(),
      token0Mint.toBuffer(),
      token1Mint.toBuffer(),
    ],
    cpSwapProgram
  );

  // Derive Raydium LP Mint PDA
  const POOL_LPMINT_SEED = Buffer.from("pool_lp_mint");
  const [raydiumLpMint] = PublicKey.findProgramAddressSync(
    [POOL_LPMINT_SEED, raydiumPoolState.toBuffer()],
    cpSwapProgram
  );

  // Derive Raydium Token Vaults
  const POOL_VAULT_SEED = Buffer.from("pool_vault");
  const [token0Vault] = PublicKey.findProgramAddressSync(
    [POOL_VAULT_SEED, raydiumPoolState.toBuffer(), token0Mint.toBuffer()],
    cpSwapProgram
  );

  const [token1Vault] = PublicKey.findProgramAddressSync(
    [POOL_VAULT_SEED, raydiumPoolState.toBuffer(), token1Mint.toBuffer()],
    cpSwapProgram
  );

  // Derive Observation State PDA
  const ORACLE_SEED = Buffer.from("observation");
  const [observationState] = PublicKey.findProgramAddressSync(
    [ORACLE_SEED, raydiumPoolState.toBuffer()],
    cpSwapProgram
  );

  // Creator LP Token Account (ATA)
  const [creatorLpToken] = PublicKey.findProgramAddressSync(
    [
      payer.publicKey.toBuffer(),
      TOKEN_PROGRAM_ID.toBuffer(),
      raydiumLpMint.toBuffer(),
    ],
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  return {
    creatorLpToken,
    raydiumAuthority,
    raydiumPoolState,
    raydiumLpMint,
    token0Vault,
    token1Vault,
    observationState,
  };
}

// Utility function to format large numbers in millions
function formatBalanceInMillions(balance) {
  if (balance >= 1_000_000) {
    return `${(balance / 1_000_000).toFixed(2)}M`;
  }
  return balance.toLocaleString();
}

async function getConfig(program) {
  const [targetConfig] = getTargetConfigPda(program);
  console.log("The targetConfig Address: ", targetConfig.toBase58());
  const targetPdaAfter = await program.account.targetConfig.fetch(targetConfig);
  const {
    inputFeeAmount: inputFeeAmountAfter,
    outputFeeAmount: outputFeeAmountAfter,
    adminKey: adminKeyAfter,
  } = targetPdaAfter;

  console.log("Input fee amount:", inputFeeAmountAfter.toString());
  console.log("Output fee amount:", outputFeeAmountAfter.toString());
  console.log("Admin key:", adminKeyAfter.toBase58());
}

async function userInfo(
  connection,
  wallet,
  token0Mint,
  token1Mint,
  user = "User"
) {
  console.log("User Info");
  const userToken0Account = await getOrCreateAssociatedTokenAccount(
    connection,
    wallet,
    token0Mint,
    wallet.publicKey,
    false
  );
  console.log(
    `${user} Token0 Mint ${token0Mint.toBase58()} Account Address : ${
      userToken0Account.address
    }`
  );
  const userToken1Account = await getOrCreateAssociatedTokenAccount(
    connection,
    wallet,
    token1Mint,
    wallet.publicKey,
    false
  );
  console.log(
    `${user} Token1 Mint ${token1Mint.toBase58()} Account Address :  ${
      userToken1Account.address
    }`
  );
  return {
    userToken0Account,
    userToken1Account,
  };
}

async function poolInfo(token0Mint, token1Mint, program, show = true) {
  console.log("\n");
  // Get pool state
  const [poolAddress] = await getPoolAddress(
    ammConfig,
    token0Mint,
    token1Mint,
    cpSwapProgram
  );

  if (show) {
    const accountInfo = await program.provider.connection.getAccountInfo(
      poolAddress
    );

    if (!accountInfo) {
      throw new Error("Pool account not found");
    }

    // Import CpmmPoolInfoLayout from Raydium SDK if available
    // For now, just show the basic info
    console.log("Pool address:", poolAddress.toString());
    console.log("Token0 Mint (WSOL):", token0Mint.toString());
    console.log("Token1 Mint (Meme):", token1Mint.toString());
  }
  return poolAddress;
}

async function checkPoolBalance(program, token0Mint, token1Mint) {
  const connection = program.provider.connection;

  const { token0Vault, token1Vault } = await poolSeedInfo(
    connection.payer || connection.wallet,
    token0Mint,
    token1Mint
  );

  try {
    const amount0 = await getAccount(connection, token0Vault);
    const amount1 = await getAccount(connection, token1Vault);

    console.log("\nPool Balances:");
    console.log("WSOL Balance:", Number(amount0.amount) / LAMPORTS_PER_SOL);
    console.log(
      "MEME Balance:",
      formatBalanceInMillions(Number(amount1.amount) / LAMPORTS_PER_SOL)
    );
  } catch (error) {
    console.error("Error getting pool balances:", error);
  }
}

// Export functions for use in other modules
export {
  createMemeMint,
  wrapSol,
  NATIVE_MINT,
  LAMPORTS_PER_SOL,
  getPoolAddress,
  userInfo,
  poolInfo,
  checkPoolBalance,
  formatBalanceInMillions,
  getConfig,
};
