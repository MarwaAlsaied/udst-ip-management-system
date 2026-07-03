const mongoose = require("mongoose");

const coInventorSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, lowercase: true, default: "" },
    userId: { type: String, trim: true, default: "" }
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true },
    fileType: { type: String, default: "" },
    filePath: { type: String, required: true },
    fileSize: { type: Number, default: 0 }
  },
  { _id: false }
);

const ipSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },

    inventorName: { type: String, required: true, trim: true },
    inventorEmail: { type: String, required: true, trim: true, lowercase: true },
    inventorUserId: { type: String, required: true, trim: true },
    inventorUsername: { type: String, required: true, trim: true },

    coInventors: { type: [coInventorSchema], default: [] },

    attachments: { type: [attachmentSchema], default: [] },

    // Legacy fields kept for backward compatibility with older UI/data.
    fileName: { type: String, default: "" },
    fileType: { type: String, default: "" },
    filePath: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },

    adminNotes: { type: String, default: "" },

    status: {
      type: String,
      enum: ["Pending Review", "Approved", "Rejected"],
      default: "Pending Review"
    },

    blockchainStatus: {
      type: String,
      enum: ["Not Recorded", "Recorded"],
      default: "Not Recorded"
    },

    nftStatus: {
      type: String,
      enum: ["Not Minted", "Minted"],
      default: "Not Minted"
    },

    blockchainSubmissionId: { type: Number, default: null },
    blockchainTxHash: { type: String, default: "" },
    blockchainRecordedAt: { type: Date, default: null },
    blockchainRecordedByWallet: { type: String, default: "" },
    blockchainGasUsed: { type: String, default: "0" },
    blockchainGasPriceWei: { type: String, default: "0" },
    blockchainGasCostWei: { type: String, default: "0" },

    nftTokenId: { type: Number, default: null },
    nftTxHash: { type: String, default: "" },
    nftMintedAt: { type: Date, default: null },
    nftMintedByWallet: { type: String, default: "" },
    nftGasUsed: { type: String, default: "0" },
    nftGasPriceWei: { type: String, default: "0" },
    nftGasCostWei: { type: String, default: "0" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("IPSubmission", ipSchema, "ip_submissions");
