const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const cors = require("cors");

const IPSubmission = require("./models/IPSubmission");
const User = require("./models/User");

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = "mongodb://127.0.0.1:27017/udst_ip_system";

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const UPLOAD_DIR = path.join(ROOT_DIR, "uploads");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(PUBLIC_DIR));
app.use("/uploads", express.static(UPLOAD_DIR));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${Date.now()}-${safeName}`);
  }
});

const allowedMimeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed"
]);

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (allowedMimeTypes.has(file.mimetype) || !file.mimetype) {
      cb(null, true);
      return;
    }
    cb(new Error("Unsupported file type."));
  }
});

const uploadSubmitFiles = upload.fields([
  { name: "mainPdf", maxCount: 1 },
  { name: "supportingZip", maxCount: 1 }
]);

function isValidEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeSubmission(doc) {
  const item = doc.toObject ? doc.toObject() : { ...doc };

  if ((!item.attachments || !item.attachments.length) && item.filePath) {
    item.attachments = [
      {
        fileName: item.fileName || path.basename(item.filePath),
        fileType: item.fileType || "",
        filePath: item.filePath,
        fileSize: item.fileSize || 0
      }
    ];
  }

  return item;
}

function buildDailySeries(submissions) {
  const last7Days = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);

    const dateStr = `${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;

    last7Days.push({
      date: dateStr,
      pending: 0,
      approved: 0,
      rejected: 0
    });
  }

  submissions.forEach((s) => {
    const d = new Date(s.createdAt);
    const dateStr = `${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;

    const day = last7Days.find((x) => x.date === dateStr);
    if (!day) return;

    if (s.status === "Pending Review") day.pending++;
    if (s.status === "Approved") day.approved++;
    if (s.status === "Rejected") day.rejected++;
  });

  return last7Days;
}

function buildRecentDaysMap(days = 7) {
  const series = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);

    const dateStr = `${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;

    series.push({
      date: dateStr,
      blockchainTransactions: 0,
      nftTransactions: 0,
      gasUsed: 0
    });
  }

  return series;
}

function toSafeNumber(value) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function sumBigIntStrings(values) {
  return values.reduce((total, value) => {
    try {
      return total + BigInt(value || 0);
    } catch (_error) {
      return total;
    }
  }, 0n);
}

function buildTransactionSeries(submissions) {
  const series = buildRecentDaysMap(7);

  submissions.forEach((submission) => {
    if (submission.blockchainRecordedAt) {
      const d = new Date(submission.blockchainRecordedAt);
      const dateStr = `${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;
      const day = series.find((item) => item.date === dateStr);

      if (day) {
        day.blockchainTransactions += submission.blockchainTxHash ? 1 : 0;
        day.gasUsed += toSafeNumber(submission.blockchainGasUsed);
      }
    }

    if (submission.nftMintedAt) {
      const d = new Date(submission.nftMintedAt);
      const dateStr = `${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;
      const day = series.find((item) => item.date === dateStr);

      if (day) {
        day.nftTransactions += submission.nftTxHash ? 1 : 0;
        day.gasUsed += toSafeNumber(submission.nftGasUsed);
      }
    }
  });

  return series;
}




async function seedDefaultUsers() {
  const defaultUsers = [
    {
      fullName: "IP Office Admin",
      username: "admin",
      userId: "admin001",
      email: "admin@udst.qa",
      password: "admin123",
      role: "admin",
      isActive: true
    },
    {
      fullName: "Marwa Student",
      username: "marwa",
      userId: "student001",
      email: "student@udst.qa",
      password: "student123",
      role: "inventor",
      isActive: true
    }
  ];

  for (const userData of defaultUsers) {
    const existing = await User.findOne({ userId: userData.userId });
    if (!existing) {
      await User.create(userData);
      console.log(`Seeded user: ${userData.userId}`);
    }
  }
}

app.post("/api/login", async (req, res) => {
  try {
    const userId = String(req.body.userId || "").trim();
    const password = String(req.body.password || "");

    if (!userId || !password) {
      return res.status(400).json({ message: "User ID and password are required." });
    }

    const user = await User.findOne({ userId, isActive: true }).lean();

    if (!user || String(user.password) !== password) {
      return res.status(401).json({ message: "Invalid credentials." });
    }

    return res.json({
      message: "Login successful.",
      user: {
        _id: user._id,
        fullName: user.fullName,
        username: user.username,
        userId: user.userId,
        email: user.email,
        role: user.role,
        isActive: user.isActive
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Login failed." });
  }
});

app.post("/submit-ip", uploadSubmitFiles, async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    const inventorName = String(req.body.inventorName || "").trim();
    const inventorEmail = String(req.body.inventorEmail || "").trim().toLowerCase();
    const inventorUserId = String(req.body.inventorUserId || "").trim();
    const inventorUsername = String(req.body.inventorUsername || "").trim();

    if (!title || !description || !inventorName || !inventorEmail || !inventorUserId || !inventorUsername) {
      return res.status(400).json({ message: "Missing required submission fields." });
    }

    if (!isValidEmail(inventorEmail)) {
      return res.status(400).json({ message: "Main inventor email is not valid." });
    }

    let coInventors = [];
    if (req.body.coInventors) {
      try {
        const parsed = JSON.parse(req.body.coInventors);
        coInventors = Array.isArray(parsed) ? parsed : [];
      } catch (_error) {
        return res.status(400).json({ message: "Co-inventor data is invalid." });
      }
    }

    const invalidCoInventor = coInventors.find((item) => item.email && !isValidEmail(item.email));
    if (invalidCoInventor) {
      return res.status(400).json({ message: `Invalid co-inventor email: ${invalidCoInventor.email}` });
    }

    const mainPdf = req.files?.mainPdf?.[0];
    const supportingZip = req.files?.supportingZip?.[0];

    if (!mainPdf) {
      return res.status(400).json({ message: "Please upload the main IP document." });
    }

    const mainFileName = String(mainPdf.originalname || "").toLowerCase();
    const isAllowedMainDocument = [".pdf", ".doc", ".docx"].some((ext) => mainFileName.endsWith(ext));

    if (!isAllowedMainDocument) {
      return res.status(400).json({ message: "The main IP document must be a PDF, DOC, or DOCX file." });
    }

    if (supportingZip && !supportingZip.originalname.toLowerCase().endsWith(".zip")) {
      return res.status(400).json({ message: "The supporting file must be a ZIP file." });
    }

    const attachments = [
      {
        label: "Main IP Document",
        fileName: mainPdf.originalname,
        fileType: mainPdf.mimetype || "",
        filePath: `uploads/${mainPdf.filename}`,
        fileSize: mainPdf.size || 0
      }
    ];

    if (supportingZip) {
      attachments.push({
        label: "Supporting Files",
        fileName: supportingZip.originalname,
        fileType: supportingZip.mimetype || "",
        filePath: `uploads/${supportingZip.filename}`,
        fileSize: supportingZip.size || 0
      });
    }

    const firstFile = attachments[0];

    const submission = await IPSubmission.create({
      title,
      description,
      inventorName,
      inventorEmail,
      inventorUserId,
      inventorUsername,
      coInventors,
      attachments,
      fileName: firstFile.fileName,
      fileType: firstFile.fileType,
      filePath: firstFile.filePath,
      fileSize: firstFile.fileSize,
      status: "Pending Review",
      blockchainStatus: "Not Recorded",
      nftStatus: "Not Minted",
      adminNotes: ""
    });

    return res.status(201).json({
      message: "Submission saved successfully.",
      submission: sanitizeSubmission(submission)
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: error.message || "Submission failed." });
  }
});

app.get("/api/my-submissions/:userId", async (req, res) => {
  try {
    const submissions = await IPSubmission.find({ inventorUserId: req.params.userId }).sort({ createdAt: -1 });
    return res.json({ submissions: submissions.map(sanitizeSubmission) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Could not load submissions." });
  }
});

app.get("/api/admin/submissions", async (_req, res) => {
  try {
    const submissions = await IPSubmission.find().sort({ createdAt: -1 });
    return res.json({ submissions: submissions.map(sanitizeSubmission) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Could not load admin submissions." });
  }
});

app.get("/api/admin/stats", async (_req, res) => {
  try {
    const submissions = await IPSubmission.find().sort({ createdAt: -1 }).lean();

    const total = submissions.length;
    const pending = submissions.filter((s) => s.status === "Pending Review" || s.status === "Submitted").length;
    const approved = submissions.filter((s) => s.status === "Approved").length;
    const rejected = submissions.filter((s) => s.status === "Rejected").length;
    const recorded = submissions.filter((s) => s.blockchainStatus === "Recorded").length;
    const minted = submissions.filter((s) => s.nftStatus === "Minted").length;
    const blockchainTransactions = submissions.filter((s) => s.blockchainTxHash).length;
    const nftTransactions = submissions.filter((s) => s.nftTxHash).length;
    const totalTransactions = blockchainTransactions + nftTransactions;
    const totalGasUsed = submissions.reduce(
      (sum, item) => sum + toSafeNumber(item.blockchainGasUsed) + toSafeNumber(item.nftGasUsed),
      0
    );
    const totalGasCostWei = sumBigIntStrings(
      submissions.flatMap((item) => [item.blockchainGasCostWei, item.nftGasCostWei])
    ).toString();

    return res.json({
      summary: {
        total,
        pending,
        approved,
        rejected,
        recorded,
        minted,
        blockchainTransactions,
        nftTransactions,
        totalTransactions,
        totalGasUsed,
        totalGasCostWei
      },
      statusBreakdown: [
        { label: "Pending", value: pending },
        { label: "Approved", value: approved },
        { label: "Rejected", value: rejected }
      ],
      blockchainBreakdown: [
        { label: "Recorded", value: recorded },
        { label: "Not Recorded", value: total - recorded },
        { label: "Minted", value: minted },
        { label: "Not Minted", value: total - minted }
      ],
      activity7Days: buildDailySeries(submissions),
      transaction7Days: buildTransactionSeries(submissions)
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Could not load admin stats." });
  }
});


app.patch("/api/submissions/:id/review", async (req, res) => {
  try {
    const action = String(req.body.action || "").trim();
    const adminNotes = String(req.body.adminNotes || "").trim();

    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({ message: "Invalid review action." });
    }

    const update = {
      status: action === "approve" ? "Approved" : "Rejected",
      adminNotes
    };

    const submission = await IPSubmission.findByIdAndUpdate(req.params.id, update, { new: true });

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    return res.json({
      message: "Submission updated.",
      submission: sanitizeSubmission(submission)
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Review update failed." });
  }
});

app.patch("/api/submissions/:id/blockchain-complete", async (req, res) => {
  try {
    const payload = {
      blockchainStatus: "Recorded",
      blockchainSubmissionId: Number(req.body.blockchainSubmissionId) || null,
      blockchainTxHash: String(req.body.blockchainTxHash || "").trim(),
      blockchainRecordedAt: req.body.blockchainRecordedAt ? new Date(req.body.blockchainRecordedAt) : new Date(),
      blockchainRecordedByWallet: String(req.body.blockchainRecordedByWallet || "").trim(),
      blockchainGasUsed: String(req.body.blockchainGasUsed || "0").trim() || "0",
      blockchainGasPriceWei: String(req.body.blockchainGasPriceWei || "0").trim() || "0",
      blockchainGasCostWei: String(req.body.blockchainGasCostWei || "0").trim() || "0"
    };

    const submission = await IPSubmission.findByIdAndUpdate(req.params.id, payload, { new: true });

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    return res.json({
      message: "Blockchain record saved.",
      submission: sanitizeSubmission(submission)
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Blockchain update failed." });
  }
});

app.patch("/api/submissions/:id/mint-complete", async (req, res) => {
  try {
    const payload = {
      nftStatus: "Minted",
      nftTokenId: Number(req.body.nftTokenId) || null,
      nftTxHash: String(req.body.nftTxHash || "").trim(),
      nftMintedAt: req.body.nftMintedAt ? new Date(req.body.nftMintedAt) : new Date(),
      nftMintedByWallet: String(req.body.nftMintedByWallet || "").trim(),
      nftGasUsed: String(req.body.nftGasUsed || "0").trim() || "0",
      nftGasPriceWei: String(req.body.nftGasPriceWei || "0").trim() || "0",
      nftGasCostWei: String(req.body.nftGasCostWei || "0").trim() || "0"
    };

    const submission = await IPSubmission.findByIdAndUpdate(req.params.id, payload, { new: true });

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    return res.json({
      message: "NFT mint saved.",
      submission: sanitizeSubmission(submission)
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "NFT update failed." });
  }
});
//this is the new code i added :
app.get("/api/admin/transactions", async (req, res) => {
  try {
    const submissions = await IPSubmission.find({})
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    const transactions = submissions
      .filter(item =>
        item.blockchainTxHash ||
        item.nftTxHash ||
        item.blockchainStatus === "Recorded" ||
        item.nftStatus === "Minted"
      )
      .map(item => ({
        _id: item._id,
        title: item.title || "",
        inventorName: item.inventorName || "",
        inventorUserId: item.inventorUserId || "",
        status: item.status || "",
        blockchainStatus: item.blockchainStatus || "Not Recorded",
        nftStatus: item.nftStatus || "Not Minted",
        blockchainTxHash: item.blockchainTxHash || "",
        nftTxHash: item.nftTxHash || "",
        blockchainRecordedAt: item.blockchainRecordedAt || null,
        nftMintedAt: item.nftMintedAt || null,
        blockchainRecordedByWallet: item.blockchainRecordedByWallet || "",
        nftMintedByWallet: item.nftMintedByWallet || "",
        blockchainGasUsed: item.blockchainGasUsed || "0",
        blockchainGasPriceWei: item.blockchainGasPriceWei || "0",
        blockchainGasCostWei: item.blockchainGasCostWei || "0",
        nftGasUsed: item.nftGasUsed || "0",
        nftGasPriceWei: item.nftGasPriceWei || "0",
        nftGasCostWei: item.nftGasCostWei || "0",
        createdAt: item.createdAt || null,
        updatedAt: item.updatedAt || null
      }));

    res.json({ transactions });
  } catch (error) {
    console.error("Error loading admin transactions:", error);
    res.status(500).json({ error: "Failed to load admin transactions." });
  }
});

app.get("/api/debug/users", async (_req, res) => {
  try {
    const users = await User.find().lean();
    return res.json({ users });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Could not load users." });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  const status = error instanceof multer.MulterError ? 400 : 500;
  res.status(status).json({ message: error.message || "Unexpected server error." });
});

async function startServer() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log("MongoDB connected (local)");

    await seedDefaultUsers();

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Startup error:", error);
  }
}

startServer();
