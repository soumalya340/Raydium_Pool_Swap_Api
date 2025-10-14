import {
    Connection,
    Keypair,
    LAMPORTS_PER_SOL,
    sendAndConfirmTransaction,
    Transaction,
    PublicKey,
    ComputeBudgetProgram,
} from "@solana/web3.js";
import { Program, AnchorProvider } from "@coral-xyz/anchor";
import bs58 from "bs58";
import dotenv from "dotenv";
dotenv.config();
import idl from "./idl.json" with { type: "json" };
import { getTargetConfigPda } from "./utils.js";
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

/**
 * Initialize a new target configuration if it doesn't exist
 * @param {Connection} connection - Solana connection
 * @param {Program} program - Anchor program instance
 * @param {Keypair} adminWallet - Admin wallet keypair
 * @param {number} inputFeeAmount - Input fee amount in basis points (e.g., 100 for 1%)
 * @param {number} outputFeeAmount - Output fee amount in basis points (e.g., 100 for 1%)
 * @returns {Promise<string>} Transaction signature
 */
async function initializeConfig(connection, program, adminWallet, inputFeeAmount = 100, outputFeeAmount = 100) {
    console.log("Initializing target config...");
    
    const [targetConfig] = getTargetConfigPda(program);
    
    // Check if config already exists
    const accountInfo = await connection.getAccountInfo(targetConfig);
    if (accountInfo) {
        console.log("❌ Target config already exists. Use updateConfig() instead.");
        throw new Error("Target config already exists");
    }
    
    try {
        const inputFeeAmountBN = new BN(inputFeeAmount);
        const outputFeeAmountBN = new BN(outputFeeAmount);
        
        console.log("Creating target config with:");
        console.log("Input fee amount:", inputFeeAmount, "basis points");
        console.log("Output fee amount:", outputFeeAmount, "basis points");
        console.log("Admin key:", adminWallet.publicKey.toBase58());
        
        const tx = await program.methods
            .initConfig(
                inputFeeAmountBN,
                outputFeeAmountBN,
                adminWallet.publicKey
            )
            .accounts({
                caller: adminWallet.publicKey,
                targetConfig: targetConfig,
                systemProgram: PublicKey.default,
            })
            .signers([adminWallet])
            .rpc();
            
        console.log("✅ Target config initialized successfully!");
        console.log("Transaction signature:", tx);
        return tx;
        
    } catch (error) {
        console.error("❌ Failed to initialize target config:", error);
        throw error;
    }
}

/**
 * Update existing target configuration
 * @param {Connection} connection - Solana connection
 * @param {Program} program - Anchor program instance
 * @param {Keypair} adminWallet - Admin wallet keypair
 * @param {PublicKey} newAdminKey - New admin public key (optional)
 * @param {number} inputFeeAmount - New input fee amount in basis points (optional, 0 to skip)
 * @param {number} outputFeeAmount - New output fee amount in basis points (optional, 0 to skip)
 * @returns {Promise<string>} Transaction signature
 */
async function updateConfig(connection, program, adminWallet, newAdminKey = null, inputFeeAmount = 0, outputFeeAmount = 0) {
    console.log("Updating target config...");
    
    const [targetConfig] = getTargetConfigPda(program);
    
    // Check if config exists
    const accountInfo = await connection.getAccountInfo(targetConfig);
    if (!accountInfo) {
        console.log("❌ Target config does not exist. Use initializeConfig() first.");
        throw new Error("Target config does not exist");
    }
    
    try {
        // Fetch current config to show what we're updating
        const currentConfig = await program.account.targetConfig.fetch(targetConfig);
        console.log("Current config:");
        console.log("Input fee amount:", currentConfig.inputFeeAmount.toString(), "basis points");
        console.log("Output fee amount:", currentConfig.outputFeeAmount.toString(), "basis points");
        console.log("Admin key:", currentConfig.adminKey.toBase58());
        
        const newAdminKeyToUse = newAdminKey || adminWallet.publicKey;
        const inputFeeAmountBN = new BN(inputFeeAmount);
        const outputFeeAmountBN = new BN(outputFeeAmount);
        
        console.log("\nUpdating config with:");
        console.log("New admin key:", newAdminKeyToUse.toBase58());
        console.log("New input fee amount:", inputFeeAmount > 0 ? inputFeeAmount : "unchanged", "basis points");
        console.log("New output fee amount:", outputFeeAmount > 0 ? outputFeeAmount : "unchanged", "basis points");
        
        const tx = await program.methods
            .updateConfig(
                newAdminKeyToUse,
                inputFeeAmountBN,
                outputFeeAmountBN
            )
            .accounts({
                caller: adminWallet.publicKey,
                targetConfig: targetConfig,
            })
            .signers([adminWallet])
            .rpc();
            
        console.log("✅ Target config updated successfully!");
        console.log("Transaction signature:", tx);
        return tx;
        
    } catch (error) {
        console.error("❌ Failed to update target config:", error);
        throw error;
    }
}

/**
 * Get current target configuration information
 * @param {Connection} connection - Solana connection
 * @param {Program} program - Anchor program instance
 * @returns {Promise<Object>} Configuration object with fees and admin key
 */
async function getConfigInfo(connection, program) {
    console.log("Fetching target config information...");
    
    const [targetConfig] = getTargetConfigPda(program);
    
    try {
        // Check if config exists
        const accountInfo = await connection.getAccountInfo(targetConfig);
        if (!accountInfo) {
            console.log("❌ Target config does not exist.");
            return null;
        }
        
        // Fetch config data
        const config = await program.account.targetConfig.fetch(targetConfig);
        
        const configInfo = {
            targetConfigAddress: targetConfig.toBase58(),
            inputFeeAmount: config.inputFeeAmount.toString(),
            outputFeeAmount: config.outputFeeAmount.toString(),
            adminKey: config.adminKey.toBase58(),
            inputFeePercentage: (Number(config.inputFeeAmount) / 10000 * 100).toFixed(2),
            outputFeePercentage: (Number(config.outputFeeAmount) / 10000 * 100).toFixed(2),
        };
        
        console.log("✅ Target config information:");
        console.log("Config address:", configInfo.targetConfigAddress);
        console.log("Input fee amount:", configInfo.inputFeeAmount, "basis points", `(${configInfo.inputFeePercentage}%)`);
        console.log("Output fee amount:", configInfo.outputFeeAmount, "basis points", `(${configInfo.outputFeePercentage}%)`);
        console.log("Admin key:", configInfo.adminKey);
        
        return configInfo;
        
    } catch (error) {
        console.error("❌ Failed to fetch target config:", error);
        throw error;
    }
}

/**
 * Setup connection and program instance
 * @returns {Promise<{connection: Connection, program: Program, wallet: Keypair}>}
 */
async function setupConnection() {
    console.log("Connecting to cluster:", process.env.CLUSTER?.toUpperCase());
    
    // Connect to cluster
    const connection = new Connection(getClusterUrl(), "confirmed");
    
    // Load admin wallet
    const privateKey = process.env.PRIVATE_KEY;
    if (!privateKey) {
        throw new Error("PRIVATE_KEY environment variable is required");
    }
    
    const keypairData = bs58.decode(privateKey);
    const secretKey = Uint8Array.from(keypairData);
    const wallet = Keypair.fromSecretKey(secretKey);
    
    console.log("Admin public key:", wallet.publicKey.toBase58());
    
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
    
    return { connection, program, wallet };
}

/**
 * Main function to handle command line arguments
 */
async function main() {
    try {
        const { connection, program, wallet } = await setupConnection();
        
        // Parse command-line arguments
        const action = process.argv[2];
        const args = process.argv.slice(3);
        
        switch (action) {
            case "init":
                // Usage: node admin.js init [inputFee] [outputFee]
                const inputFee = args[0] ? parseInt(args[0]) : 100;
                const outputFee = args[1] ? parseInt(args[1]) : 100;
                await initializeConfig(connection, program, wallet, inputFee, outputFee);
                break;
                
            case "update":
                // Usage: node admin.js update [newAdminKey] [inputFee] [outputFee]
                // Check if first argument is a valid PublicKey (starts with specific patterns)
                let newAdminKey = null;
                let newInputFee = 0;
                let newOutputFee = 0;
                
                if (args.length >= 1) {
                    // Try to determine if first arg is a PublicKey or fee
                    const firstArg = args[0];
                    // PublicKey is typically 32-44 characters and contains only base58 chars
                    if (firstArg.length > 30 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(firstArg)) {
                        try {
                            newAdminKey = new PublicKey(firstArg);
                            newInputFee = args[1] ? parseInt(args[1]) : 0;
                            newOutputFee = args[2] ? parseInt(args[2]) : 0;
                        } catch (e) {
                            // If it fails, treat as fee
                            newInputFee = parseInt(firstArg);
                            newOutputFee = args[1] ? parseInt(args[1]) : 0;
                        }
                    } else {
                        // Treat as fee
                        newInputFee = parseInt(firstArg);
                        newOutputFee = args[1] ? parseInt(args[1]) : 0;
                    }
                }
                
                await updateConfig(connection, program, wallet, newAdminKey, newInputFee, newOutputFee);
                break;
                
            case "info":
                // Usage: node admin.js info
                await getConfigInfo(connection, program);
                break;
                
            default:
                console.log("Usage:");
                console.log("  Initialize config: node admin.js init [inputFee] [outputFee]");
                console.log("  Update config:     node admin.js update [newAdminKey] [inputFee] [outputFee]");
                console.log("  Get config info:   node admin.js info");
                console.log("");
                console.log("Examples:");
                console.log("  node admin.js init 100 100                    # Initialize with 1% fees");
                console.log("  node admin.js update 200 150                  # Update fees to 2% and 1.5%");
                console.log("  node admin.js update <PUBKEY> 0 0             # Change admin only");
                console.log("  node admin.js update <PUBKEY> 200 150         # Change admin and fees");
                console.log("  node admin.js info                             # Show current config");
                break;
        }
        
    } catch (error) {
        console.error("Error:", error.message);
        process.exit(1);
    }
}

// Export functions for use in other modules
export {
    initializeConfig,
    updateConfig,
    getConfigInfo,
    setupConnection
};

// Run main function if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
    main();
}
