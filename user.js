import {
    Connection,
    Keypair,
    LAMPORTS_PER_SOL,
    sendAndConfirmTransaction,
    Transaction,
    PublicKey,
    ComputeBudgetProgram,
} from "@solana/web3.js";
import { 
    NATIVE_MINT,
    TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Program, AnchorProvider} from "@coral-xyz/anchor";
import bs58 from "bs58";
import dotenv from "dotenv";
dotenv.config();
import idl from "./idl.json" with { type: "json" };
import { ammConfig, cpSwapProgram } from "./config.js";
import {
    getPoolAddress,
    poolSeedInfo,
    userInfo,
    getTargetConfigPda,
} from "./utils.js";

import { BN } from "bn.js";


/////////////////////////// Helper Functions ///////////////////////////
function getClusterUrl() {
  let cluster;
  try {
    cluster = process.env.CLUSTER;
  } catch (error) {
    cluster = "DEVNET";
  }
  switch (cluster?.toUpperCase()) {
    case "DEVNET":
      return "https://api.devnet.solana.com";
    case "TESTNET":
      return "https://api.testnet.solana.com";
    case "LOCALNET":
      return "http://127.0.0.1:8899";
    case "CUSTOM":
      return (
        process.env.CUSTOM_RPC ||
        (() => {
          throw new Error(
            "CUSTOM_RPC environment variable is required for CUSTOM cluster"
          );
        })()
      );
    default:
      throw new Error("Invalid cluster");
  }
}

async function getSpecificPoolAddress(wallet, quoteTokenMint, baseTokenMint) {
    const { token0Vault, token1Vault, observationState } = await poolSeedInfo(
        wallet,
        quoteTokenMint,
        baseTokenMint
    );
    const poolAddress = await getPoolAddress(
        ammConfig,
        quoteTokenMint,
        baseTokenMint,
        cpSwapProgram
    );
  return {
    poolAddress,
    token0Vault,
    token1Vault,
    observationState
  }
  
}


async function quoteToBaseSwap(connection, program, wallet, amount, token0Mint, token1Mint) {
    console.log("Quote to Base Swap");
  const {
    userToken0Account: userToken0Account,
    userToken1Account: userToken1Account,
  } = await userInfo(connection, wallet, token0Mint, token1Mint);

  const { poolAddress, token0Vault: tokenInputVault, token1Vault: tokenOutputVault, observationState } = await getSpecificPoolAddress(wallet, token0Mint, token1Mint);

  const [targetConfig] = getTargetConfigPda(program);
  const targetPdaAfter = await program.account.targetConfig.fetch(targetConfig);
  const { adminKey } = targetPdaAfter;
  console.log("Admin Key : ", adminKey.toString());

  const { userToken0Account: adminKeyTokenInputAccount, userToken1Account: adminKeyTokenOutputAccount } = await userInfo(connection, wallet, token0Mint, token1Mint,"Admin");
   

  const amount_in = new BN(amount * LAMPORTS_PER_SOL);
  // Build the swap instruction - accounts depend on direction
  console.log("Amount to swap : ", amount_in.toString());
  try {
    const swapIx = await program.methods
        .proxySwapBaseInput(amount_in, new BN(0))
        .accounts({
            ammConfig: ammConfig,
            poolState: poolAddress[0],
            inputTokenAccount: userToken0Account.address,
            outputTokenAccount: userToken1Account.address,
            inputVault: tokenInputVault,
            outputVault: tokenOutputVault,
            inputTokenProgram: TOKEN_PROGRAM_ID,
            outputTokenProgram: TOKEN_PROGRAM_ID,
            inputTokenMint: token0Mint,
            outputTokenMint: token1Mint,
            observationState: observationState,
            adminInputTokenAccount: adminKeyTokenInputAccount.address,
            adminOutputTokenAccount: adminKeyTokenOutputAccount.address,
      })
      .accounts({
          payer: wallet.publicKey,
      })
      .signers([wallet])
      .instruction();
        
    // Add compute budget instruction
    const computeBudgetIx = ComputeBudgetProgram.setComputeUnitLimit({
      units: 400_000,
    });

    // Create and send transaction
    const transaction = new Transaction().add(computeBudgetIx).add(swapIx);
    console.log("Starting Swap...");
      
    const swapTx = await sendAndConfirmTransaction(
        connection,
        transaction,
        [wallet],
        { skipPreflight: true }
      );

    console.log("✅ Swap successful! Transaction signature:", swapTx);
  } catch (error) {
    console.error("❌ Swap failed:", error);
    if (error.logs) {
      console.log("Error logs:", error.logs);
    }
    throw error;
  }
}

async function baseToQuoteSwap(connection, program, wallet, amount, token0Mint, token1Mint) {
  console.log("Base to Quote Swap");
  console.log("TestA");
  const {
    userToken0Account: userToken0Account,
    userToken1Account: userToken1Account,
  } = await userInfo(connection, wallet, token0Mint, token1Mint);

  console.log("Test0");
  const { poolAddress, token0Vault: tokenOutputVault, token1Vault: tokenInputVault, observationState } = await getSpecificPoolAddress(wallet, token1Mint, token0Mint);

  console.log("Test1");
  const [targetConfig] = getTargetConfigPda(program);
  const targetPdaAfter = await program.account.targetConfig.fetch(targetConfig);
  const { adminKey } = targetPdaAfter;
  console.log("Admin Key : ", adminKey.toString());
   const { userToken0Account: adminKeyTokenInputAccount, userToken1Account: adminKeyTokenOutputAccount } = await userInfo(connection, wallet, token0Mint, token1Mint,"Admin");
   

  const amount_in = new BN(amount * LAMPORTS_PER_SOL);
  // Build the swap instruction - accounts depend on direction
  console.log("Amount to swap : ", amount_in.toString());
  try {
    const swapIx = await program.methods
        .proxySwapBaseInput(amount_in, new BN(0))
        .accounts({
            ammConfig: ammConfig,
            poolState: poolAddress[0],
            inputTokenAccount: userToken0Account.address,
            outputTokenAccount: userToken1Account.address,
            inputVault: tokenInputVault,
            outputVault: tokenOutputVault,
            inputTokenProgram: TOKEN_PROGRAM_ID,
            outputTokenProgram: TOKEN_PROGRAM_ID,
            inputTokenMint: token0Mint,
            outputTokenMint: token1Mint,
            observationState: observationState,
            adminInputTokenAccount: adminKeyTokenInputAccount.address,
            adminOutputTokenAccount: adminKeyTokenOutputAccount.address,
      })
      .accounts({
          payer: wallet.publicKey,
      })
      .signers([wallet])
      .instruction();
        
    // Add compute budget instruction
    const computeBudgetIx = ComputeBudgetProgram.setComputeUnitLimit({
      units: 400_000,
    });

    // Create and send transaction
    const transaction = new Transaction().add(computeBudgetIx).add(swapIx);
    console.log("Starting Swap...");
      
    const swapTx = await sendAndConfirmTransaction(
        connection,
        transaction,
        [wallet],
        { skipPreflight: true }
      );

    console.log("✅ Swap successful! Transaction signature:", swapTx);
  } catch (error) {
    console.error("❌ Swap failed:", error);
    if (error.logs) {
      console.log("Error logs:", error.logs);
    }
    throw error;
  }
  
}

async function main() {
  console.log("Starting program");
  try {
    console.log("Connecting to cluster : ", process.env.CLUSTER?.toUpperCase());
    // Connect to a specific cluster
    const connection = new Connection(getClusterUrl(), "confirmed");
    const privateKey = process.env.PRIVATE_KEY;

    if (!privateKey) {
      throw new Error("PRIVATE_KEY environment variable is required");
    }
    const keypairData = bs58.decode(privateKey);
    const secretKey = Uint8Array.from(keypairData);
    const wallet = Keypair.fromSecretKey(secretKey);
    console.log("Public key : ", wallet.publicKey.toBase58());
    // Setup provider
    const provider = new AnchorProvider(
      connection,
      {
        publicKey: wallet.publicKey,
        signTransaction: async (tx) => {
          tx.partialSign(wallet);
          return tx;
        },
        signAllTransactions: async (txs) => {
          return txs.map((t) => {
            t.partialSign(wallet);
            return t;
          });
        },
      },
      { commitment: "confirmed" }
    );

    const program = new Program(idl, provider);

    // Parse command-line arguments
    const action = process.argv[2];
    const args = process.argv.slice(3);
    switch(action){
        case "quoteToBase":
            const token0Mint = NATIVE_MINT;
            const token1Mint = new PublicKey(
                "9E9xpB6VxiU5Mhyegn3ixHt12fHD2vGZV9YxLg4qyTgb"
            );
            quoteToBaseSwap(connection, program, wallet, args[0], token0Mint, token1Mint);
            break;
        case "baseToQuote":
            const token0MintInput = new PublicKey(
                "9E9xpB6VxiU5Mhyegn3ixHt12fHD2vGZV9YxLg4qyTgb"
            );
            const token1MintOutput = NATIVE_MINT;
            baseToQuoteSwap(connection, program, wallet, args[0], token0MintInput, token1MintOutput);
            break;
        default:
            console.log("Invalid command");
            break;
    }


  } catch (error) {
    console.error("Error:", error.message);
  }
}

main();
