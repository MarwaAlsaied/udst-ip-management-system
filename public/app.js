(function () {
  let provider = null;
  let signer = null;
  let contract = null;
  let currentAccount = null;
  let currentChainId = null;

  let currentUser = null;
  let authScreen = "landing";
  let helpTab = "about";
  let inventorTab = "dashboard";
  let adminTab = "overview";
  let adminApprovedFilter = "all";
  let inventorSubmissions = [];
  let adminSubmissions = [];
  let adminStats = null;
  let adminTransactions = [];
  let coInventorCounter = 0;

  let statusChart = null;
  let activityChart = null;
  let transactionChart = null;
  let gasChart = null;
  let transactionTypeChart = null;

  const USER_STORAGE_KEY = "udst_ip_logged_user";
  const SEPOLIA_CHAIN_ID = 11155111;
  const SEPOLIA_CHAIN_ID_HEX = "0xaa36a7";

  function getStoredUser() {
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_error) {
      return null;
    }
  }

  function setStoredUser(user) {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  }

  function clearStoredUser() {
    localStorage.removeItem(USER_STORAGE_KEY);
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  function hasValue(value) {
    return String(value || "").trim().length > 0;
  }

  function shortAddress(address) {
    return address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "";
  }

  function formatDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
  }

  function shortenHash(hash) {
    if (!hash) return "—";
    return hash.length > 18 ? `${hash.slice(0, 10)}...${hash.slice(-8)}` : hash;
  }

  function normalizeBigIntString(value) {
    try {
      return BigInt(value || 0).toString();
    } catch (_error) {
      return "0";
    }
  }

  function getReceiptGasPrice(receipt) {
    return receipt?.gasPrice ?? receipt?.effectiveGasPrice ?? 0n;
  }

  function buildReceiptMetrics(receipt) {
    const gasUsed = receipt?.gasUsed ?? 0n;
    const gasPrice = getReceiptGasPrice(receipt);

    return {
      gasUsed: normalizeBigIntString(gasUsed),
      gasPriceWei: normalizeBigIntString(gasPrice),
      gasCostWei: normalizeBigIntString(gasUsed * gasPrice)
    };
  }

  function formatInteger(value) {
    const amount = Number(value || 0);
    return Number.isFinite(amount) ? amount.toLocaleString() : "0";
  }

  function formatGasCostEth(weiValue) {
    try {
      return Number(ethers.formatEther(weiValue || "0")).toFixed(6);
    } catch (_error) {
      return "0.000000";
    }
  }

  function createChartTooltipCallbacks(mode = "default") {
    return {
      title(items) {
        if (!items?.length) return "";
        return `Date: ${items[0].label}`;
      },
      label(context) {
        const label = context.dataset?.label || "";
        const value = context.parsed?.y ?? context.parsed ?? 0;

        if (mode === "gas") {
          return `${label}: ${formatInteger(value)} gas`;
        }

        return `${label}: ${formatInteger(value)}`;
      }
    };
  }

  function createChartOptions(mode = "default") {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false
      },
      plugins: {
        legend: {
          labels: {
            color: "#37546b",
            boxWidth: 14,
            usePointStyle: true,
            pointStyle: "circle",
            font: {
              weight: "600"
            }
          }
        },
        tooltip: {
          backgroundColor: "rgba(13, 38, 59, 0.96)",
          titleColor: "#ffffff",
          bodyColor: "#dce8f2",
          borderColor: "rgba(255,255,255,0.08)",
          borderWidth: 1,
          padding: 12,
          displayColors: true,
          callbacks: createChartTooltipCallbacks(mode)
        }
      },
      scales: {
        x: {
          grid: {
            display: false
          },
          ticks: {
            color: "#70889a"
          }
        },
        y: {
          beginAtZero: true,
          grid: {
            color: "rgba(31, 71, 103, 0.08)"
          },
          ticks: {
            color: "#70889a",
            precision: 0
          }
        }
      }
    };
  }

  function etherscanTxUrl(txHash) {
    if (!txHash) return "#";
    return `https://sepolia.etherscan.io/tx/${txHash}`;
  }

  function certificateEtherscanLink(hash) {
    if (!hash) return "—";
    return `<a href="${etherscanTxUrl(hash)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shortenHash(hash))}</a>`;
  }

  function renderCertificateView(submission) {
    return `
      <div class="certificate-wrap approval-certificate-wrap">
        <div class="certificate-card approval-certificate-card">
          <div class="certificate-top approval-certificate-top">Intellectual Property Approval Certificate</div>
          <div class="certificate-title approval-certificate-title">Issued upon approval by the relevant external intellectual property authority</div>
          <div class="certificate-subtitle approval-certificate-subtitle">
            This certifies that the submitted intellectual property has been approved by the relevant external intellectual property authority and the approval has been formally recorded.
          </div>

          <div class="certificate-main approval-certificate-main">
            <div class="certificate-row"><span>Submission Title</span><strong>${escapeHtml(submission.title || "—")}</strong></div>
            <div class="certificate-row"><span>Main Inventor</span><strong>${escapeHtml(submission.inventorName || "—")}</strong></div>
            <div class="certificate-row"><span>University ID</span><strong>${escapeHtml(submission.inventorUserId || "—")}</strong></div>
            <div class="certificate-row"><span>Approval Status</span><strong>${submission.nftStatus === "Minted" ? "Certificate Issued" : "Awaiting External Approval"}</strong></div>
            <div class="certificate-row"><span>Date Issued</span><strong>${formatDate(submission.nftMintedAt || submission.blockchainRecordedAt)}</strong></div>
            <div class="certificate-row"><span>Reference No.</span><strong>${submission.nftTokenId ?? submission.blockchainSubmissionId ?? "—"}</strong></div>
          </div>

          <div class="certificate-footer approval-certificate-footer">
            This approval certificate is presented through the UDST Blockchain IP dApp for inventor reference and printing.
          </div>

          <div class="certificate-actions">
            <button class="btn btn-secondary" id="printCertificateBtn">Print / Save PDF</button>
          </div>
        </div>
      </div>
    `;
  }

  function showMessage(id, text, type = "success") {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = `message ${type}`;
    el.textContent = text;
  }

  function getStatusClass(status) {
    if (status === "Approved") return "status-approved";
    if (status === "Rejected") return "status-rejected";
    if (status === "Recorded") return "status-recorded";
    if (status === "Minted") return "status-minted";
    if (status === "Certificate Issued") return "status-issued";
    return "status-pending";
  }

  function isSepolia() {
    const normalized = String(currentChainId || "").toLowerCase();
    return (
      Number(currentChainId) === SEPOLIA_CHAIN_ID ||
      normalized === SEPOLIA_CHAIN_ID_HEX
    );
  }

  function getAttachments(submission) {
    if (Array.isArray(submission.attachments) && submission.attachments.length) return submission.attachments;
    if (submission.filePath) {
      return [{ fileName: submission.fileName || "File", fileType: submission.fileType || "", filePath: submission.filePath, fileSize: submission.fileSize || 0 }];
    }
    return [];
  }

  function buildFileUrl(filePath) {
    if (!filePath) return "";
    return `/${String(filePath).replace(/\\/g, "/").replace(/^\/+/, "")}`;
  }

  async function detectWalletState() {
    if (!window.ethereum) return;

    provider = new ethers.BrowserProvider(window.ethereum);

    const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
    currentChainId = String(chainIdHex).toLowerCase();

    const accounts = await provider.listAccounts();
    if (!accounts.length) {
      signer = null;
      currentAccount = null;
      contract = null;
      return;
    }

    signer = await provider.getSigner();
    currentAccount = await signer.getAddress();

    if (
      typeof CONTRACT_ADDRESS === "string" &&
      CONTRACT_ADDRESS.startsWith("0x") &&
      CONTRACT_ADDRESS.length === 42
    ) {
      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
    }
  }

  async function connectWallet() {
    try {
      if (!window.ethereum) {
        alert("MetaMask is not installed.");
        return;
      }

      provider = new ethers.BrowserProvider(window.ethereum);
      await provider.send("eth_requestAccounts", []);

      signer = await provider.getSigner();
      currentAccount = await signer.getAddress();

      const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
      currentChainId = parseInt(chainIdHex, 16);

      contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);

      renderView();
    } catch (error) {
      console.error(error);
      alert(error.message || "Wallet connection failed.");
    }
  }

  async function api(url, options) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Request failed.");
    return data;
  }

  async function loginUser() {
    const userId = document.getElementById("loginUserId")?.value.trim() || "";
    const password = document.getElementById("loginPassword")?.value || "";
    if (!userId || !password) {
      showMessage("loginMessage", "Please enter your user ID and password.", "error");
      return;
    }

    try {
      const data = await api("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, password })
      });
      currentUser = data.user;
      setStoredUser(currentUser);
      if (currentUser.role === "inventor") {
        inventorTab = "dashboard";
        await fetchInventorSubmissions();
      } else {
        adminTab = "overview";
        await fetchAdminSubmissions();
        await fetchAdminStats();
        await fetchAdminTransactions();
        await detectWalletState();
      }
      renderView();
    } catch (error) {
      console.error(error);
      showMessage("loginMessage", error.message || "Login failed.", "error");
    }
  }

  function logout() {
    clearStoredUser();
    currentUser = null;
    inventorSubmissions = [];
    adminSubmissions = [];
    adminStats = null;
    adminTransactions = [];
    currentAccount = null;
    currentChainId = null;
    provider = null;
    signer = null;
    contract = null;
    authScreen = "landing";
    renderView();
  }

  async function fetchInventorSubmissions() {
    if (!currentUser) return;
    const data = await api(`/api/my-submissions/${encodeURIComponent(currentUser.userId)}`);
    inventorSubmissions = data.submissions || [];
  }

  async function fetchAdminSubmissions() {
    const data = await api("/api/admin/submissions");
    adminSubmissions = data.submissions || [];
  }

  async function fetchAdminStats() {
    const data = await api("/api/admin/stats");
    adminStats = data;
  }

  async function fetchAdminTransactions() {
    const data = await api("/api/admin/transactions");
    adminTransactions = Array.isArray(data) ? data : (data.transactions || []);
  }

  async function submitInventorSubmission() {
    const title = document.getElementById("ipTitle")?.value.trim() || "";
    const description = document.getElementById("ipDescription")?.value.trim() || "";
    const inventorName = document.getElementById("inventorName")?.value.trim() || "";
    const inventorUserId = document.getElementById("inventorUserId")?.value.trim() || "";
    const inventorEmail = document.getElementById("inventorEmail")?.value.trim() || "";
    const inventorUsername = currentUser?.username || "";
    const mainFile = document.getElementById("mainPdfFile")?.files?.[0] || null;
    const supportingZipFile = document.getElementById("supportingZipFile")?.files?.[0] || null;
    const submitMessage = document.getElementById("submitMessage");

    submitMessage.className = "message";
    submitMessage.textContent = "";

    if (!hasValue(title)) {
      submitMessage.className = "message error";
      submitMessage.textContent = "Please enter the IP title.";
      return;
    }

    if (!hasValue(description)) {
      submitMessage.className = "message error";
      submitMessage.textContent = "Please enter the IP description.";
      return;
    }

    if (!mainFile) {
      submitMessage.className = "message error";
      submitMessage.textContent = "Please upload the main IP document.";
      return;
    }

    const allowedMainExtensions = [".pdf", ".doc", ".docx"];

    if (!allowedMainExtensions.some((ext) => mainFile.name.toLowerCase().endsWith(ext))) {
      submitMessage.className = "message error";
      submitMessage.textContent = "The main IP document must be a PDF, DOC, or DOCX file.";
      return;
    }

    if (supportingZipFile && !supportingZipFile.name.toLowerCase().endsWith(".zip")) {
      submitMessage.className = "message error";
      submitMessage.textContent = "The supporting file must be a ZIP file.";
      return;
    }

    const coInventors = collectCoInventors().filter(
      (item) => hasValue(item.name) || hasValue(item.email) || hasValue(item.universityId)
    );

    const coInventorError = validateCoInventors(coInventors, inventorEmail, inventorUserId);
    if (coInventorError) {
      submitMessage.className = "message error";
      submitMessage.textContent = coInventorError;
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("description", description);
    formData.append("inventorName", inventorName);
    formData.append("inventorEmail", inventorEmail);
    formData.append("inventorUserId", inventorUserId);
    formData.append("inventorUsername", inventorUsername);
    formData.append("coInventors", JSON.stringify(coInventors));
    formData.append("mainPdf", mainFile);

    if (supportingZipFile) {
      formData.append("supportingZip", supportingZipFile);
    }

    try {
      const response = await fetch("/submit-ip", {
        method: "POST",
        body: formData
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Submission failed.");
      }

      submitMessage.className = "message success";
      submitMessage.textContent = "IP submission sent successfully.";

      await fetchInventorSubmissions();
      inventorTab = "mySubmissions";
      renderView();
    } catch (error) {
      submitMessage.className = "message error";
      submitMessage.textContent = error.message || "Submission failed.";
    }
  }

  async function reviewSubmission(id, action) {
    try {
      const notes = document.getElementById(`notes-${id}`)?.value || "";
      await api(`/api/submissions/${id}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, adminNotes: notes })
      });
      await refreshAdminData();
    } catch (error) {
      console.error(error);
      alert(error.message || "Review failed.");
    }
  }

  async function issueCertificate(id) {
    const submission = adminSubmissions.find((item) => item._id === id);
    if (!submission) return;
    if (!contract || !currentAccount) {
      alert("Connect the admin wallet first.");
      return;
    }
    if (!isSepolia()) {
      alert("Please switch MetaMask to Sepolia.");
      return;
    }

    try {
      const recordTx = await contract.recordApprovedIP(
        submission.title,
        submission.description,
        submission._id,
        submission.inventorName,
        submission.inventorUserId
      );
      const recordReceipt = await recordTx.wait();
      const submissionId = await contract.getSubmissionIdByMongoId(submission._id);
      const recordMetrics = buildReceiptMetrics(recordReceipt);

      await api(`/api/submissions/${id}/blockchain-complete`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockchainSubmissionId: Number(submissionId),
          blockchainTxHash: recordReceipt.hash,
          blockchainRecordedByWallet: currentAccount,
          blockchainRecordedAt: new Date().toISOString(),
          blockchainGasUsed: recordMetrics.gasUsed,
          blockchainGasPriceWei: recordMetrics.gasPriceWei,
          blockchainGasCostWei: recordMetrics.gasCostWei
        })
      });

      const mintTx = await contract.mintCertificate(submissionId);
      const mintReceipt = await mintTx.wait();
      const tokenId = await contract.getTokenIdBySubmissionId(submissionId);
      const mintMetrics = buildReceiptMetrics(mintReceipt);

      await api(`/api/submissions/${id}/mint-complete`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nftTokenId: Number(tokenId),
          nftTxHash: mintReceipt.hash,
          nftMintedByWallet: currentAccount,
          nftMintedAt: new Date().toISOString(),
          nftGasUsed: mintMetrics.gasUsed,
          nftGasPriceWei: mintMetrics.gasPriceWei,
          nftGasCostWei: mintMetrics.gasCostWei
        })
      });

      await refreshAdminData();
      alert("Blockchain record and NFT certificate were completed.");
    } catch (error) {
      console.error(error);
      alert(error.shortMessage || error.message || "Blockchain transaction failed.");
    }
  }

  async function retryMintOnly(id) {
    const submission = adminSubmissions.find((item) => item._id === id);
    if (!submission || !submission.blockchainSubmissionId) {
      alert("Submission has not been recorded on-chain yet.");
      return;
    }
    if (!contract || !currentAccount) {
      alert("Connect the admin wallet first.");
      return;
    }

    try {
      const mintTx = await contract.mintCertificate(submission.blockchainSubmissionId);
      const mintReceipt = await mintTx.wait();
      const tokenId = await contract.getTokenIdBySubmissionId(submission.blockchainSubmissionId);
      const mintMetrics = buildReceiptMetrics(mintReceipt);

      await api(`/api/submissions/${id}/mint-complete`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nftTokenId: Number(tokenId),
          nftTxHash: mintReceipt.hash,
          nftMintedByWallet: currentAccount,
          nftMintedAt: new Date().toISOString(),
          nftGasUsed: mintMetrics.gasUsed,
          nftGasPriceWei: mintMetrics.gasPriceWei,
          nftGasCostWei: mintMetrics.gasCostWei
        })
      });
      await refreshAdminData();
      alert("NFT certificate issued successfully.");
    } catch (error) {
      console.error(error);
      alert(error.shortMessage || error.message || "Minting failed.");
    }
  }

  async function refreshAdminData() {
    await fetchAdminSubmissions();
    await fetchAdminStats();
    await fetchAdminTransactions();
    renderView();
  }

  function openSubmissionDetails(viewerRole, id) {
    const list = viewerRole === "admin" ? adminSubmissions : inventorSubmissions;
    const submission = list.find((item) => item._id === id);
    if (!submission) return;

    const modal = document.getElementById("submissionModal");
    const body = document.getElementById("modalBody");

    const attachmentsHtml = submission.attachments?.length
      ? submission.attachments.map((file) => {
          const href = file.filePath?.startsWith("/") ? file.filePath : `/${file.filePath}`;
          return `<a href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(file.fileName || "Attachment")}</a>`;
        }).join("<br>")
      : "—";

    const coInventorsHtml = submission.coInventors?.length
      ? submission.coInventors
          .map((person) =>
            `${escapeHtml(person.name || "—")} - ${escapeHtml(person.email || "—")} - ${escapeHtml(person.universityId || "—")}`
          )
          .join("<br>")
      : "—";

    const adminNotesHtml = submission.adminNotes?.trim()
      ? `<div class="admin-notes-box">${escapeHtml(submission.adminNotes)}</div>`
      : `<div class="admin-notes-box empty">No admin notes yet.</div>`;

    if (viewerRole === "inventor") {
      const inventorReviewStatus =
        submission.status === "Rejected"
          ? "Rejected"
          : submission.status === "Approved"
            ? "Approved"
            : "Pending Review";

      const certificateIssued = submission.nftStatus === "Minted" ? "Issued" : "Not Yet Issued";

      body.innerHTML = `
        ${detailRow("Title", escapeHtml(submission.title || "—"))}
        ${detailRow("Description", escapeHtml(submission.description || "—"))}
        ${detailRow("Main inventor", `${escapeHtml(submission.inventorName || "—")} (${escapeHtml(submission.inventorUserId || "—")})`)}
        ${detailRow("Email", escapeHtml(submission.inventorEmail || "—"))}
        ${detailRow("Review status", escapeHtml(inventorReviewStatus))}
        ${detailRow("Certificate", escapeHtml(certificateIssued))}
        ${detailRow("Admin notes", adminNotesHtml, true)}
        ${detailRow("Submitted", formatDate(submission.createdAt))}
        ${detailRow("Attachments", attachmentsHtml, true)}
        ${detailRow("Co-inventors", coInventorsHtml, true)}

        ${
          submission.nftStatus === "Minted"
            ? `
              <div class="modal-action-row">
                <button class="btn btn-primary" onclick="window.openCertificate('${submission._id}')">View Certificate</button>
              </div>
            `
            : ""
        }
      `;
    } else {
      body.innerHTML = `
        ${detailRow("Title", escapeHtml(submission.title || "—"))}
        ${detailRow("Description", escapeHtml(submission.description || "—"))}
        ${detailRow("Main inventor", `${escapeHtml(submission.inventorName || "—")} (${escapeHtml(submission.inventorUserId || "—")})`)}
        ${detailRow("Email", escapeHtml(submission.inventorEmail || "—"))}
        ${detailRow("Status", escapeHtml(submission.status || "—"))}
        ${detailRow("Blockchain", escapeHtml(submission.blockchainStatus || "Not Recorded"))}
        ${detailRow("NFT", escapeHtml(submission.nftStatus || "Not Minted"))}
        ${detailRow("Admin notes", adminNotesHtml, true)}
        ${detailRow("Submitted", formatDate(submission.createdAt))}
        ${detailRow("Blockchain tx", submission.blockchainTxHash ? certificateEtherscanLink(submission.blockchainTxHash) : "—", true)}
        ${detailRow("NFT tx", submission.nftTxHash ? certificateEtherscanLink(submission.nftTxHash) : "—", true)}
        ${detailRow("Attachments", attachmentsHtml, true)}
        ${detailRow("Co-inventors", coInventorsHtml, true)}
      `;
    }

    modal.style.display = "flex";
  }

  function openCertificate(id) {
    const submission = inventorSubmissions.find((item) => item._id === id);
    if (!submission) return;

    const modal = document.getElementById("submissionModal");
    const body = document.getElementById("modalBody");

    body.innerHTML = renderCertificateView(submission);
    modal.style.display = "flex";

    document.getElementById("printCertificateBtn")?.addEventListener("click", () => {
      const printWindow = window.open("", "_blank", "width=900,height=700");
      if (!printWindow) return;

      printWindow.document.write(`
        <html>
          <head>
            <title>Approval Certificate</title>
            <style>
              body {
                font-family: Arial, sans-serif;
                background: #f5f7fb;
                padding: 30px;
                color: #17324d;
              }
              .certificate-card {
                max-width: 900px;
                margin: 0 auto;
                background: #fff;
                border: 3px solid #d9e3f0;
                border-radius: 18px;
                padding: 32px;
                box-shadow: 0 8px 30px rgba(0,0,0,0.06);
              }
              .certificate-top {
                text-align: center;
                font-size: 18px;
                font-weight: 700;
                margin-bottom: 14px;
              }
              .certificate-title {
                text-align: center;
                font-size: 34px;
                font-weight: 800;
                margin-bottom: 10px;
              }
              .certificate-subtitle {
                text-align: center;
                font-size: 16px;
                color: #5c7088;
                margin-bottom: 28px;
                line-height: 1.7;
              }
              .certificate-main {
                display: grid;
                gap: 12px;
              }
              .certificate-row {
                display: grid;
                grid-template-columns: 220px 1fr;
                gap: 16px;
                padding: 10px 0;
                border-bottom: 1px solid #e8eef6;
              }
              .certificate-row span {
                font-weight: 700;
              }
              .certificate-footer {
                margin-top: 28px;
                text-align: center;
                color: #5c7088;
                line-height: 1.6;
              }
              a {
                color: #1f5fbf;
                text-decoration: none;
              }
            </style>
          </head>
          <body>
            ${renderCertificateView(submission)}
            <script>
              window.onload = function() {
                window.print();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    });
  }

  function openNFTRecord(record) {
    const modal = document.getElementById("submissionModal");
    const body = document.getElementById("modalBody");

    if (!modal || !body) {
      console.error("submissionModal or modalBody not found");
      return;
    }

    body.innerHTML = `
      <div class="certificate-wrap">
        <div class="certificate-card">
          <div class="certificate-top">UDST Blockchain IP dApp</div>
          <div class="certificate-title">NFT Certificate of Intellectual Property</div>
          <div class="certificate-subtitle">
            This certificate confirms that the intellectual property submission has been
            recorded on blockchain and issued as an NFT certificate.
          </div>

          <div class="certificate-main">
            <div class="certificate-row"><span>Submission Title</span><strong>${escapeHtml(record.title || "—")}</strong></div>
            <div class="certificate-row"><span>Main Inventor</span><strong>${escapeHtml(record.inventorName || "—")}</strong></div>
            <div class="certificate-row"><span>University ID</span><strong>${escapeHtml(record.inventorUserId || record.universityId || "—")}</strong></div>
            <div class="certificate-row"><span>Status</span><strong>${escapeHtml(record.status || "—")}</strong></div>
            <div class="certificate-row"><span>Blockchain Status</span><strong>${escapeHtml(record.blockchainStatus || "—")}</strong></div>
            <div class="certificate-row"><span>NFT Status</span><strong>${escapeHtml(record.nftStatus || "—")}</strong></div>
            <div class="certificate-row"><span>Blockchain Submission ID</span><strong>${escapeHtml(record.blockchainSubmissionId ?? record.blockchainId ?? "—")}</strong></div>
            <div class="certificate-row"><span>NFT Token ID</span><strong>${escapeHtml(record.nftTokenId ?? record.tokenId ?? "—")}</strong></div>
            <div class="certificate-row"><span>Recorded At</span><strong>${formatDate(record.blockchainRecordedAt || record.recordedAt)}</strong></div>
            <div class="certificate-row"><span>Minted At</span><strong>${formatDate(record.nftMintedAt || record.mintedAt)}</strong></div>
            <div class="certificate-row"><span>Recorded By Wallet</span><strong>${escapeHtml(record.blockchainRecordedByWallet || record.recordedByWallet || record.recordedBy || "—")}</strong></div>
            <div class="certificate-row"><span>Minted By Wallet</span><strong>${escapeHtml(record.nftMintedByWallet || record.mintedByWallet || record.mintedBy || "—")}</strong></div>
            <div class="certificate-row"><span>Blockchain Tx</span><strong>${record.blockchainTxHash ? certificateEtherscanLink(record.blockchainTxHash) : "—"}</strong></div>
            <div class="certificate-row"><span>NFT Tx</span><strong>${record.nftTxHash ? certificateEtherscanLink(record.nftTxHash) : "—"}</strong></div>
          </div>

          <div class="certificate-footer">
            This certificate is generated by the UDST Blockchain IP dApp and references
            blockchain-backed proof recorded on the Sepolia network.
          </div>

          <div class="certificate-actions">
            <button class="btn btn-secondary" id="printNftRecordBtn">Print / Save PDF</button>
          </div>
        </div>
      </div>
    `;

    modal.style.display = "flex";

    document.getElementById("printNftRecordBtn")?.addEventListener("click", () => {
      window.print();
    });
  }

  function detailRow(label, value, allowHtml = false) {
    return `
      <div class="detail-row">
        <div class="detail-label">${label}</div>
        <div class="detail-value">${allowHtml ? value : value}</div>
      </div>
    `;
  }

  function closeModal() {
    const modal = document.getElementById("submissionModal");
    if (modal) modal.style.display = "none";
  }

  function updateTopBar() {
    const area = document.getElementById("topRightArea");
    if (!area) return;
    if (!currentUser) {
      area.innerHTML = `<div class="wallet-box">Welcome to the dApp</div>`;
      return;
    }
    const roleText = currentUser.role === "admin" ? "Admin" : "Inventor";
    area.innerHTML = `
      ${currentUser.role === "admin" ? `<button class="btn btn-primary" id="connectWalletBtn">${currentAccount ? shortAddress(currentAccount) : "Connect Wallet"}</button>` : ""}
      <div class="wallet-box">${escapeHtml(currentUser.fullName)} · ${roleText}</div>
    `;
    document.getElementById("connectWalletBtn")?.addEventListener("click", connectWallet);
  }

  function renderLandingView() {
    return `
      <section class="landing-screen">
        <div class="landing-card">
          <div class="landing-logo-wrap">
            <img src="logo.png" alt="UDST Blockchain IP dApp Logo" class="landing-logo" />
          </div>

          <div class="landing-app-name">MintGuard</div>
          <div class="landing-subtitle">
            A decentralized application for intellectual property submission, blockchain recording,
            NFT records, and approval certificate access.
          </div>

          <div class="landing-actions">
            <button class="btn btn-primary landing-login-btn" id="goToLoginBtn">Login</button>
          </div>
        </div>
      </section>
    `;
  }

  function renderLoginView() {
    return `
      <section class="login-screen welcome-screen">
        <div class="content-card login-card welcome-card">
          <div class="welcome-badge">Decentralized Application</div>
          <div class="login-title">MintGuard</div>
          <div class="login-subtitle">A secure platform for intellectual property submission, blockchain recording, NFT records, and inventor certificate access.</div>
          <div class="form-group">
            <label class="form-label">User ID</label>
            <input class="form-control" id="loginUserId" placeholder="Example: 60301746" />
          </div>
          <div class="form-group">
            <label class="form-label">Password</label>
            <input class="form-control" id="loginPassword" type="password" placeholder="Enter password" />
          </div>
          <div id="loginMessage" class="message"></div>
          <button class="btn btn-primary" id="loginBtn">Login</button>
        </div>
      </section>
    `;
  }

  function renderInventorDashboard() {
    const submissions = inventorSubmissions || [];

    const total = submissions.length;

    const pending = submissions.filter(
      s => s.status === "Pending Review" || s.status === "Pending"
    ).length;

    const approved = submissions.filter(
      s => s.status === "Approved"
    ).length;

    const rejected = submissions.filter(
      s => s.status === "Rejected"
    ).length;

    const issued = submissions.filter(
      s => s.certificateIssued || s.nftStatus === "Minted"
    ).length;

    const awaitingCertificate = approved - issued;

    return `
      <div class="page-title">Inventor Dashboard</div>
      <div class="page-subtitle">Track your submissions, review progress, and issued certificates.</div>

      <div class="info-banner">
        For submission instructions, approval process details, and certificate information,
        <span class="help-link" id="dashboardHelpLink">go to the Help page</span>.
      </div>

      <div class="inventor-stats-grid">

        <div class="stat-card inventor-stat-card inventor-stat-neutral">
          <div class="inventor-stat-head">
            <div class="inventor-stat-icon"><i class="fas fa-folder-open"></i></div>
            <div class="stat-value">${total}</div>
          </div>
          <div class="stat-label">Total Submissions</div>
          <div class="inventor-stat-note">All IP submissions linked to your account</div>
        </div>

        <div class="stat-card inventor-stat-card inventor-stat-pending">
          <div class="inventor-stat-head">
            <div class="inventor-stat-icon"><i class="fas fa-hourglass-half"></i></div>
            <div class="stat-value">${pending}</div>
          </div>
          <div class="stat-label">Submitted (Pending)</div>
          <div class="inventor-stat-note">Waiting for university review</div>
        </div>

        <div class="stat-card inventor-stat-card inventor-stat-approved">
          <div class="inventor-stat-head">
            <div class="inventor-stat-icon"><i class="fas fa-circle-check"></i></div>
            <div class="stat-value">${approved}</div>
          </div>
          <div class="stat-label">Approved</div>
          <div class="inventor-stat-note" style="margin-top:10px; line-height:1.7;">
            Externally Approved: ${issued}<br>
            Awaiting External Approval: ${awaitingCertificate > 0 ? awaitingCertificate : 0}
          </div>
        </div>

        <div class="stat-card inventor-stat-card inventor-stat-rejected">
          <div class="inventor-stat-head">
            <div class="inventor-stat-icon"><i class="fas fa-circle-xmark"></i></div>
            <div class="stat-value">${rejected}</div>
          </div>
          <div class="stat-label">Rejected</div>
          <div class="inventor-stat-note">Submission not approved by review process</div>
        </div>

      </div>

      <div class="inventor-quick-actions-card">
        <div class="section-subtitle">Quick Actions</div>
        <div class="inventor-action-row">
          <button class="btn btn-primary" id="goSubmitFromDashboard">Submit New IP</button>
          <button class="btn btn-secondary" id="goSubmissionsFromDashboard">View My Submissions</button>
          <button class="btn btn-secondary" id="goCertificatesFromDashboard">My Certificates</button>
        </div>
      </div>
    `;
  }

  function renderInventorHelpPage() {
    return `
      <div class="page-title">Help & Support</div>
      <div class="page-subtitle">Guidance for inventors on submissions, approvals, and certificates.</div>

      <div class="help-tabs">
        <button class="help-tab-btn ${helpTab === "about" ? "active" : ""}" id="helpTabAbout">About the App</button>
        <button class="help-tab-btn ${helpTab === "requirements" ? "active" : ""}" id="helpTabRequirements">Requirements</button>
        <button class="help-tab-btn ${helpTab === "submit" ? "active" : ""}" id="helpTabSubmit">How to Submit</button>
        <button class="help-tab-btn ${helpTab === "process" ? "active" : ""}" id="helpTabProcess">Approval Process</button>
        <button class="help-tab-btn ${helpTab === "faq" ? "active" : ""}" id="helpTabFaq">FAQ</button>
        <button class="help-tab-btn ${helpTab === "contact" ? "active" : ""}" id="helpTabContact">Contact</button>
      </div>

      <div class="help-content-card">
        ${
          helpTab === "about"
            ? `
              <div class="section-title">About the dApp</div>
              <div class="help-list">
                <div>This system allows students and staff to submit intellectual property (IP) for university review.</div>
                <div>After approval by UDST and the external IP authority, the submission is recorded on the blockchain and issued as an NFT-based certificate.</div>
                <div>An official IP certificate is then provided to the inventor.</div>
              </div>
            `
            : ""
        }

        ${
          helpTab === "submit"
            ? `
              <div class="section-title">How to Submit</div>
              <div class="help-list">
                <div>1. Enter the IP title and description.</div>
                <div>2. Add co-inventor details if needed.</div>
                <div>3. Upload one main IP file in PDF, DOC, or DOCX format.</div>
                <div>4. Upload one ZIP file for supporting materials if needed.</div>
                <div>5. Submit the record for review.</div>
              </div>
            `
            : ""
        }

        ${
          helpTab === "process"
            ? `
              <div class="section-title">Approval Process</div>
              <div class="help-list">
                <div>Your submission is first reviewed locally by the university.</div>
                <div>If approved by the university, it may be sent to the patent office or relevant external IP office depending on the submission type.</div>
                <div>If external approval is received, an approval certificate will be issued to you.</div>
                <div>If external approval is not received, your submission may still remain approved by the university only.</div>
              </div>
            `
            : ""
        }

        ${
          helpTab === "requirements"
            ? `
              <div class="section-title">Submission Requirements</div>
              <div class="help-list">
                <div><strong>Main document:</strong> PDF, DOC, or DOCX</div>
                <div><strong>Supporting files:</strong> ZIP only</div>
                <div><strong>Co-inventor email:</strong> must be valid</div>
                <div><strong>University ID:</strong> should be entered correctly</div>
              </div>
            `
            : ""
        }

        ${
          helpTab === "faq"
            ? `
              <div class="section-title">Frequently Asked Questions</div>
              <div class="faq-item">
                <div class="faq-question">What does Approved mean?</div>
                <div class="faq-answer">Approved means your submission has passed the university review stage. A certificate appears only after the relevant external intellectual property authority approves it.</div>
              </div>
              <div class="faq-item">
                <div class="faq-question">Where can I get my certificate?</div>
                <div class="faq-answer">If a certificate is issued, it will appear in <strong>My Submissions</strong> and also on the <strong>My Certificates</strong> page.</div>
              </div>
              <div class="faq-item">
                <div class="faq-question">What file formats can I upload?</div>
                <div class="faq-answer">The main submission file can be PDF, DOC, or DOCX. Supporting materials should be uploaded as one ZIP file.</div>
              </div>
            `
            : ""
        }

        ${
          helpTab === "contact"
            ? `
              <div class="section-title">Contact Information</div>
              <div class="help-list">
                <div><strong>Email:</strong> ipoffice@udst.qa</div>
                <div><strong>Phone:</strong> +974 0000 0000</div>
                <div><strong>Location:</strong> UDST Campus, IP Office</div>
                <div><strong>Working Hours:</strong> 8:00 AM – 2:00 PM</div>
              </div>
            `
            : ""
        }
      </div>
    `;
  }

  function renderCoInventorBlock(index, data = {}) {
    return `
      <div class="co-inventor-block" data-index="${index}">
        <div class="co-inventor-head">
          <span>Co-Inventor ${index + 1}</span>
          <button class="btn btn-secondary remove-coinventor-btn" type="button" data-index="${index}">Remove</button>
        </div>

        <div class="co-grid">
          <div class="form-group">
            <label class="form-label">Name</label>
            <input class="form-control coinventor-name" value="${escapeHtml(data.name || "")}" placeholder="Enter name" />
          </div>
          <div class="form-group">
            <label class="form-label">Email</label>
            <input class="form-control coinventor-email" value="${escapeHtml(data.email || "")}" placeholder="Enter email" />
          </div>
          <div class="form-group">
            <label class="form-label">University ID</label>
            <input class="form-control coinventor-id" value="${escapeHtml(data.universityId || "")}" placeholder="Enter university ID" />
          </div>
        </div>
      </div>
    `;
  }

  function renderInventorSubmitForm() {
    return `
      <div class="page-title">Submit IP</div>
      <div class="page-subtitle">Submit your intellectual property record for review.</div>

      <div class="section-box">
        <div class="form-label" style="margin-bottom:10px;">Submission Instructions</div>
        <div class="mini-text" style="font-size:14px; line-height:1.8; color:#4e667c;">
          Upload one main IP file in <strong>PDF, DOC, or DOCX</strong> format.<br>
          If you have extra supporting materials, upload one <strong>ZIP</strong> file.<br>
          Make sure co-inventor details are correct before submitting.<br>
          If you have any questions, check the <strong>Help</strong> page.
        </div>
      </div>

      <div class="section-box">
        <div class="co-grid">
          <div class="form-group">
            <label class="form-label">Main Inventor Name</label>
            <input class="form-control" id="inventorName" value="${escapeHtml(currentUser?.fullName || "")}" readonly />
          </div>
          <div class="form-group">
            <label class="form-label">University ID</label>
            <input class="form-control" id="inventorUserId" value="${escapeHtml(currentUser?.userId || "")}" readonly />
          </div>
          <div class="form-group">
            <label class="form-label">Email</label>
            <input class="form-control" id="inventorEmail" value="${escapeHtml(currentUser?.email || "")}" readonly />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Title</label>
          <input class="form-control" id="ipTitle" placeholder="Enter IP title" />
        </div>

        <div class="form-group">
          <label class="form-label">Description</label>
          <textarea class="form-control" id="ipDescription" placeholder="Describe your IP"></textarea>
        </div>
      </div>

      <div class="section-box">
        <div class="co-inventor-head">
          <span>Co-Inventors</span>
          <button class="btn btn-secondary" type="button" id="addCoInventorBtn">Add Co-Inventor</button>
        </div>

        <div id="coInventorsContainer"></div>
      </div>

      <div class="section-box">
        <div class="form-group">
          <label class="form-label">Main IP Document (PDF, DOC, or DOCX) <span style="color:#a13636;">*</span></label>
          <input class="form-control" type="file" id="mainPdfFile" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
          <div class="mini-text">Required. Upload one main document in PDF, DOC, or DOCX format.</div>
        </div>

        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Supporting Files (ZIP only)</label>
          <input class="form-control" type="file" id="supportingZipFile" accept=".zip,application/zip,application/x-zip-compressed" />
          <div class="mini-text">Optional. Upload one ZIP file if you want to include extra supporting materials.</div>
        </div>
      </div>

      <div class="button-row">
        <button class="btn btn-primary" id="submitIpBtn">Submit</button>
      </div>

      <div id="submitMessage" class="message"></div>
    `;
  }

  function initCoInventorForm() {
    const container = document.getElementById("coInventorsContainer");
    if (!container) return;

    function bindRemoveButtons() {
      document.querySelectorAll(".remove-coinventor-btn").forEach((btn) => {
        btn.onclick = () => {
          const block = btn.closest(".co-inventor-block");
          if (block) block.remove();
          refreshCoInventorTitles();
        };
      });
    }

    function refreshCoInventorTitles() {
      document.querySelectorAll(".co-inventor-block").forEach((block, idx) => {
        const title = block.querySelector(".co-inventor-head span");
        const removeBtn = block.querySelector(".remove-coinventor-btn");
        if (title) title.textContent = `Co-Inventor ${idx + 1}`;
        if (removeBtn) removeBtn.dataset.index = String(idx);
        block.dataset.index = String(idx);
      });
    }

    document.getElementById("addCoInventorBtn")?.addEventListener("click", () => {
      const index = container.querySelectorAll(".co-inventor-block").length;
      container.insertAdjacentHTML("beforeend", renderCoInventorBlock(index));
      bindRemoveButtons();
      refreshCoInventorTitles();
    });

    bindRemoveButtons();
    refreshCoInventorTitles();
  }

  function collectCoInventors() {
    const blocks = [...document.querySelectorAll(".co-inventor-block")];
    return blocks.map((block) => ({
      name: block.querySelector(".coinventor-name")?.value.trim() || "",
      email: block.querySelector(".coinventor-email")?.value.trim() || "",
      universityId: block.querySelector(".coinventor-id")?.value.trim() || ""
    }));
  }

  function validateCoInventors(coInventors, mainInventorEmail, mainInventorUserId) {
    const seenEmails = new Set();
    const seenIds = new Set();

    for (let i = 0; i < coInventors.length; i++) {
      const person = coInventors[i];
      const row = i + 1;

      const hasAnyField = hasValue(person.name) || hasValue(person.email) || hasValue(person.universityId);
      if (!hasAnyField) continue;

      if (!hasValue(person.name) || !hasValue(person.email) || !hasValue(person.universityId)) {
        return `Please complete all fields for Co-Inventor ${row}.`;
      }

      if (!isValidEmail(person.email)) {
        return `Please enter a valid email for Co-Inventor ${row}.`;
      }

      if (person.email.toLowerCase() === String(mainInventorEmail || "").toLowerCase()) {
        return `Co-Inventor ${row} email cannot be the same as the main inventor email.`;
      }

      if (person.universityId === String(mainInventorUserId || "")) {
        return `Co-Inventor ${row} University ID cannot be the same as the main inventor University ID.`;
      }

      if (seenEmails.has(person.email.toLowerCase())) {
        return `Duplicate co-inventor email found at Co-Inventor ${row}.`;
      }

      if (seenIds.has(person.universityId)) {
        return `Duplicate co-inventor University ID found at Co-Inventor ${row}.`;
      }

      seenEmails.add(person.email.toLowerCase());
      seenIds.add(person.universityId);
    }

    return "";
  }

  function renderMyCertificates() {
    const certificates = inventorSubmissions.filter((submission) => submission.nftStatus === "Minted");

    return `
      <div class="page-title">My Certificates</div>
      <div class="page-subtitle">View and print issued intellectual property approval certificates.</div>

      ${certificates.length ? `
        <div class="certificate-list-grid">
          ${certificates.map((submission) => `
            <div class="certificate-summary-card">
              <div class="certificate-summary-title">${escapeHtml(submission.title || "—")}</div>
              <div class="certificate-summary-meta"><strong>Inventor:</strong> ${escapeHtml(submission.inventorName || "—")}</div>
              <div class="certificate-summary-meta"><strong>Date Issued:</strong> ${formatDate(submission.nftMintedAt || submission.blockchainRecordedAt)}</div>
              <div class="certificate-summary-meta"><strong>Status:</strong> Certificate Issued</div>
              <div class="certificate-summary-actions">
                <button class="small-btn issue" onclick="window.openCertificate('${submission._id}')">View Certificate</button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : `<div class="empty-state">No certificates have been issued yet.</div>`}
    `;
  }

  function renderInventorSubmissions() {
    const rows = inventorSubmissions.map((submission) => {
      const reviewStatus =
        submission.status === "Rejected"
          ? "Rejected"
          : submission.status === "Approved"
            ? "Approved"
            : "Pending Review";

      const certificateStatus = submission.nftStatus === "Minted" ? "Certificate Issued" : "";

      return `
        <div class="submission-row">
          <div>${escapeHtml(submission.title || "—")}</div>
          <div>${submission.attachments?.length || 1}</div>
          <div class="status-stack">
            <span class="status-badge ${getStatusClass(reviewStatus)}">${escapeHtml(reviewStatus)}</span>
            ${
              certificateStatus
                ? `<span class="status-badge status-issued">${escapeHtml(certificateStatus)}</span>`
                : ""
            }
          </div>
          <div>${formatDate(submission.createdAt)}</div>
          <div class="row-actions">
            <button class="small-btn view" onclick="window.openSubmissionDetails('inventor','${submission._id}')">View</button>
            ${
              submission.nftStatus === "Minted"
                ? `<button class="small-btn issue" onclick="window.openCertificate('${submission._id}')">Certificate</button>`
                : ""
            }
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="page-title">My Submissions</div>
      <div class="page-subtitle">Review the status of your IP submissions and issued certificates.</div>

      ${
        inventorSubmissions.length
          ? `
            <div class="list-header">
              <div>Title</div>
              <div>Files</div>
              <div>Status</div>
              <div>Submitted</div>
              <div>Actions</div>
            </div>
            ${rows}
          `
          : `<div class="empty-state">You have not submitted any IP records yet.</div>`
      }
    `;
  }

  function renderAdminWarnings() {
    let html = "";
    if (!currentAccount) {
      html += `<div class="alert-warning">Connect the admin wallet to record approved submissions and mint certificates.</div>`;
    } else if (!isSepolia()) {
      html += `<div class="alert-warning">Wrong network. Switch MetaMask to Sepolia. Current chain: ${escapeHtml(String(currentChainId || "none"))}</div>`;
    }
    return html;
  }

  function renderAdminOverview() {
    const total = adminSubmissions.length;
    const pending = adminSubmissions.filter((s) => s.status === "Pending Review").length;
    const approved = adminSubmissions.filter((s) => s.status === "Approved").length;
    const rejected = adminSubmissions.filter((s) => s.status === "Rejected").length;
    const totalTransactions = adminStats?.summary?.totalTransactions || 0;
    const totalGasUsed = adminStats?.summary?.totalGasUsed || 0;
    const totalGasCostWei = adminStats?.summary?.totalGasCostWei || "0";

    const approvedRecordedMinted = adminSubmissions.filter(
      (s) => s.status === "Approved" && s.blockchainStatus === "Recorded" && s.nftStatus === "Minted"
    ).length;

    const approvedAwaitingBlockchain = adminSubmissions.filter(
      (s) => s.status === "Approved" && !(s.blockchainStatus === "Recorded" && s.nftStatus === "Minted")
    ).length;

    return `
      <div class="page-title">Admin Overview</div>
      <div class="page-subtitle">Submission statistics and blockchain activity</div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-value">${total}</div>
          <div class="stat-label">Total Submissions</div>
        </div>

        <div class="stat-card">
          <div class="stat-value">${pending}</div>
          <div class="stat-label">Pending Requests</div>
        </div>

        <div class="stat-card">
          <div class="stat-value">${approved}</div>
          <div class="stat-label">Approved Submissions</div>
          <div class="mini-text" style="margin-top:10px; line-height:1.7;">
            ${approvedRecordedMinted} certificates issued<br>
            ${approvedAwaitingBlockchain} awaiting recording
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-value">${rejected}</div>
          <div class="stat-label">Rejected Submissions</div>
        </div>

        <div class="stat-card">
          <div class="stat-value">${formatInteger(totalTransactions)}</div>
          <div class="stat-label">Blockchain Transactions</div>
        </div>

        <div class="stat-card">
          <div class="stat-value">${formatInteger(totalGasUsed)}</div>
          <div class="stat-label">Total Gas Used</div>
          <div class="mini-text" style="margin-top:10px; line-height:1.7;">
            ${formatGasCostEth(totalGasCostWei)} ETH total cost
          </div>
        </div>
      </div>

      <div class="chart-grid">
        <div class="section-box">
          <div class="page-subtitle" style="margin-bottom:12px;">Approved records status</div>
          <canvas id="statusChart"></canvas>
        </div>

        <div class="section-box">
          <div class="page-subtitle" style="margin-bottom:12px;">Last 7 days activity</div>
          <canvas id="activityChart"></canvas>
        </div>
      </div>
    `;
  }

  function renderAdminTable(mode) {
    let filtered = adminSubmissions;

    if (mode === "pending") filtered = adminSubmissions.filter((s) => s.status === "Pending Review");
    if (mode === "approved") filtered = adminSubmissions.filter((s) => s.status === "Approved");
    if (mode === "rejected") filtered = adminSubmissions.filter((s) => s.status === "Rejected");

    if (mode === "approved") {
      if (adminApprovedFilter === "awaitingExternal") {
        filtered = filtered.filter(
          (s) => !(s.blockchainStatus === "Recorded" && s.nftStatus === "Minted")
        );
      }

      if (adminApprovedFilter === "externallyApproved") {
        filtered = filtered.filter(
          (s) => s.blockchainStatus === "Recorded" && s.nftStatus === "Minted"
        );
      }
    }

    return `
      <div class="page-title">${mode === 'all' ? 'All Submissions' : mode.charAt(0).toUpperCase() + mode.slice(1) + ' Submissions'}</div>
      <div class="page-subtitle">Review requests, record to blockchain, and issue certificates</div>

      ${
        mode === "approved"
          ? `
            <div class="admin-filter-row">
              <button class="filter-chip ${adminApprovedFilter === "all" ? "active" : ""}" id="filterApprovedAll">All Approved</button>
              <button class="filter-chip ${adminApprovedFilter === "awaitingExternal" ? "active" : ""}" id="filterAwaitingExternal">Awaiting External Approval</button>
              <button class="filter-chip ${adminApprovedFilter === "externallyApproved" ? "active" : ""}" id="filterExternallyApproved">Externally Approved</button>
            </div>
          `
          : ""
      }

      ${renderAdminWarnings()}

      ${filtered.length ? `
        <div class="list-header"><div>Title</div><div>Inventor</div><div>Status</div><div>Submitted</div><div>Actions</div></div>
        ${filtered.map((submission) => {
          const externalStatus =
            submission.blockchainStatus === "Recorded" && submission.nftStatus === "Minted"
              ? "Externally Approved"
              : "Awaiting External Approval";

          const externalBadgeClass =
            externalStatus === "Externally Approved"
              ? "status-issued"
              : "status-pending";

          return `
            <div class="submission-row">
              <div>${escapeHtml(submission.title)}</div>
              <div>${escapeHtml(submission.inventorName)}</div>
              <div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                  ${
                    mode === "approved"
                      ? `
                        <span class="status-badge ${getStatusClass(submission.blockchainStatus)}">
                          ${escapeHtml(submission.blockchainStatus)}
                        </span>
                        <span class="status-badge ${getStatusClass(submission.nftStatus)}">
                          ${escapeHtml(submission.nftStatus)}
                        </span>
                      `
                      : `
                        <span class="status-badge ${getStatusClass(submission.status)}">
                          ${escapeHtml(submission.status)}
                        </span>
                        
                      `
                  }
                </div>
              </div>
              <div>${formatDate(submission.createdAt)}</div>
              <div class="row-actions">
                <button class="small-btn view" onclick="window.openSubmissionDetails('admin','${submission._id}')">View</button>

                ${submission.status === "Pending Review"
                  ? `<button class="small-btn approve" onclick="window.reviewSubmission('${submission._id}','approve')">Approve</button>
                    <button class="small-btn reject" onclick="window.reviewSubmission('${submission._id}','reject')">Reject</button>`
                  : ""}

                ${submission.status === "Approved" && submission.blockchainStatus === "Not Recorded"
                  ? `<button
                      class="small-btn issue tooltip"
                      data-tooltip="Records the IP on blockchain and mints an NFT after external approval."
                      onclick="window.issueCertificate('${submission._id}')"
                    >
                      Record & Mint
                    </button>`
                  : ""}

                ${submission.status === "Approved" && submission.blockchainStatus === "Recorded" && submission.nftStatus === "Not Minted"
                  ? `<button
                      class="small-btn review tooltip"
                      data-tooltip="Mints the NFT after the blockchain record has already been created."
                      onclick="window.retryMintOnly('${submission._id}')"
                    >
                      Mint NFT
                    </button>`
                  : ""}
              </div>
            </div>
            ${submission.status === "Pending Review" ? `<div style="padding:0 12px 16px 12px; border-bottom:1px solid #edf2f7;"><label class="form-label" style="margin-top:10px;">Admin Notes</label><textarea class="form-control" id="notes-${submission._id}" placeholder="Optional notes"></textarea></div>` : ""}
          `;
        }).join("")}
      ` : `<div class="empty-state">No submissions found.</div>`}
    `;
  }

  function renderAdminNftRecords() {
    const records = adminSubmissions.filter((submission) => submission.nftStatus === "Minted" || submission.blockchainStatus === "Recorded");

    return `
      <div class="page-title">NFT Records</div>
      <div class="page-subtitle">Review recorded NFT details without changing the rest of the dashboard layout.</div>
      ${renderAdminWarnings()}
      ${records.length ? `
        <div class="list-header" style="grid-template-columns: 1.4fr 1fr 1.2fr 1fr;">
          <div>Title</div>
          <div>Inventor Name</div>
          <div>NFT Record</div>
          <div>Date Issued</div>
        </div>
        ${records.map((submission) => `
          <div class="submission-row" style="grid-template-columns: 1.4fr 1fr 1.2fr 1fr;">
            <div>${escapeHtml(submission.title || "—")}</div>
            <div>${escapeHtml(submission.inventorName || "—")}</div>
            <div>
              <button class="small-btn view" onclick='window.openNFTRecord(${JSON.stringify(submission)})'>View Record</button>
              <div class="mini-text" style="margin-top:8px;">${submission.nftTxHash ? `Tx: ${escapeHtml(shortenHash(submission.nftTxHash))}` : submission.blockchainTxHash ? `Tx: ${escapeHtml(shortenHash(submission.blockchainTxHash))}` : "Tx: —"}</div>
            </div>
            <div>${formatDate(submission.blockchainRecordedAt)}</div>
          </div>
        `).join("")}
      ` : `<div class="empty-state">No NFT records are available yet.</div>`}
    `;
  }

  function renderAdminTransactions() {
    const totalTransactions = adminStats?.summary?.totalTransactions || adminTransactions.length;
    const recordTransactions = adminStats?.summary?.blockchainTransactions || 0;
    const mintTransactions = adminStats?.summary?.nftTransactions || 0;
    const totalGasUsed = adminStats?.summary?.totalGasUsed || 0;
    const totalGasCostWei = adminStats?.summary?.totalGasCostWei || "0";
    const latestTransaction = adminTransactions[0] || null;

    return `
      <div class="page-title">Transactions</div>
      <div class="page-subtitle">Blockchain recording, NFT minting activity, and gas trends</div>
      ${renderAdminWarnings()}
      <div class="stats-grid transaction-stats-grid">
        <div class="stat-card accent-blue">
          <div class="stat-value">${formatInteger(totalTransactions)}</div>
          <div class="stat-label">Total Transactions</div>
        </div>

        <div class="stat-card accent-rose">
          <div class="stat-value">${formatInteger(recordTransactions)}</div>
          <div class="stat-label">Record Transactions</div>
        </div>

        <div class="stat-card accent-gold">
          <div class="stat-value">${formatInteger(mintTransactions)}</div>
          <div class="stat-label">Mint Transactions</div>
        </div>

        <div class="stat-card accent-navy">
          <div class="stat-value">${formatInteger(totalGasUsed)}</div>
          <div class="stat-label">Gas Used</div>
          <div class="mini-text" style="margin-top:10px;">${formatGasCostEth(totalGasCostWei)} ETH spent</div>
        </div>
      </div>

      <div class="transaction-dashboard-grid">
        <div class="section-box transaction-hero">
          <div class="page-subtitle" style="margin-bottom:12px;">Last 7 days transactions</div>
          <canvas id="transactionChart"></canvas>
        </div>

        <div class="section-box">
          <div class="page-subtitle" style="margin-bottom:12px;">Transaction mix</div>
          <canvas id="transactionTypeChart"></canvas>
        </div>

        <div class="section-box transaction-hero">
          <div class="page-subtitle" style="margin-bottom:12px;">Gas consumed in last 7 days</div>
          <canvas id="gasChart"></canvas>
        </div>

        <div class="section-box transaction-summary-card">
          <div class="page-subtitle" style="margin-bottom:12px;">Latest blockchain activity</div>
          ${
            latestTransaction
              ? `
                <div class="transaction-summary-row"><span>Title</span><strong>${escapeHtml(latestTransaction.title || "—")}</strong></div>
                <div class="transaction-summary-row"><span>Inventor</span><strong>${escapeHtml(latestTransaction.inventorName || "—")}</strong></div>
                <div class="transaction-summary-row"><span>Record Status</span><strong>${escapeHtml(latestTransaction.blockchainStatus || "—")}</strong></div>
                <div class="transaction-summary-row"><span>Mint Status</span><strong>${escapeHtml(latestTransaction.nftStatus || "—")}</strong></div>
                <div class="transaction-summary-row"><span>Recorded</span><strong>${formatDate(latestTransaction.blockchainRecordedAt)}</strong></div>
                <div class="transaction-summary-row"><span>Minted</span><strong>${formatDate(latestTransaction.nftMintedAt)}</strong></div>
              `
              : `<div class="mini-text" style="line-height:1.8;">No blockchain activity has been saved yet. As soon as you record or mint on-chain, this section will update automatically.</div>`
          }
        </div>
      </div>

      ${adminTransactions.length ? `
        <div class="section-box">
          <div class="page-subtitle" style="margin-bottom:12px;">Transaction log</div>
          <div class="list-header" style="grid-template-columns: 1.2fr 1fr 1.1fr 1.1fr 1fr 1fr;">
            <div>Title</div>
            <div>Inventor</div>
            <div>Blockchain Tx</div>
            <div>NFT Tx</div>
            <div>Recorded</div>
            <div>Minted</div>
          </div>
          ${adminTransactions.map((item) => `
            <div class="submission-row" style="grid-template-columns: 1.2fr 1fr 1.1fr 1.1fr 1fr 1fr;">
              <div>${escapeHtml(item.title)}</div>
              <div>${escapeHtml(item.inventorName)}</div>
              <div>
                <div style="margin-bottom:6px;">
                  <span class="status-badge ${getStatusClass(item.blockchainStatus)}">${escapeHtml(item.blockchainStatus)}</span>
                </div>
                ${
                  item.blockchainTxHash
                    ? `<a href="${etherscanTxUrl(item.blockchainTxHash)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shortenHash(item.blockchainTxHash))}</a>`
                    : "—"
                }
              </div>
              <div>
                <div style="margin-bottom:6px;">
                  <span class="status-badge ${getStatusClass(item.nftStatus)}">${escapeHtml(item.nftStatus)}</span>
                </div>
                ${
                  item.nftTxHash
                    ? `<a href="${etherscanTxUrl(item.nftTxHash)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shortenHash(item.nftTxHash))}</a>`
                    : "—"
                }
              </div>
              <div>${formatDate(item.blockchainRecordedAt)}</div>
              <div>${formatDate(item.nftMintedAt)}</div>
            </div>
          `).join("")}
        </div>
      ` : `<div class="empty-state">No blockchain transactions found yet.</div>`}
    `;
  }

  function renderAdminPanel() {
    if (adminTab === "overview") return renderAdminOverview();
    if (adminTab === "transactions") return renderAdminTransactions();
    if (adminTab === "nftRecords") return renderAdminNftRecords();
    return renderAdminTable(adminTab);
  }

  function buildAdminCharts() {
    console.log("adminStats inside buildAdminCharts:", adminStats);

    if (!adminStats || typeof Chart === "undefined") return;

    const statusCanvas = document.getElementById("statusChart");
    const activityCanvas = document.getElementById("activityChart");
    const transactionCanvas = document.getElementById("transactionChart");
    const gasCanvas = document.getElementById("gasChart");
    const transactionTypeCanvas = document.getElementById("transactionTypeChart");

    if (statusChart) statusChart.destroy();
    if (activityChart) activityChart.destroy();
    if (transactionChart) transactionChart.destroy();
    if (gasChart) gasChart.destroy();
    if (transactionTypeChart) transactionTypeChart.destroy();

    if (statusCanvas) {
      const recorded = adminStats.summary?.recorded || 0;
      const approved = adminStats.summary?.approved || 0;

      const awaiting = approved - recorded;

      statusChart = new Chart(statusCanvas, {
        type: "doughnut",
        data: {
          labels: ["Recorded & Minted", "Awaiting Blockchain"],
          datasets: [
            {
              data: [recorded, awaiting > 0 ? awaiting : 0],
              backgroundColor: ["#4aa3df", "#f25c7f"]
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              labels: {
                color: "#37546b",
                usePointStyle: true,
                pointStyle: "circle",
                font: {
                  weight: "600"
                }
              }
            }
          }
        }
      });
    }

    if (activityCanvas) {
      activityChart = new Chart(activityCanvas, {
        type: "bar",
        data: {
          labels: adminStats.activity7Days.map(i => i.date),
          datasets: [
            {
              label: "Pending",
              data: adminStats.activity7Days.map(i => i.pending || 0),
              backgroundColor: "#4aa3df",
              borderRadius: 10
            },
            {
              label: "Approved",
              data: adminStats.activity7Days.map(i => i.approved || 0),
              backgroundColor: "#28b27c",
              borderRadius: 10
            },
            {
              label: "Rejected",
              data: adminStats.activity7Days.map(i => i.rejected || 0),
              backgroundColor: "#f25c7f",
              borderRadius: 10
            }
          ]
        },
        options: createChartOptions()
      });
    }

    if (transactionCanvas) {
      transactionChart = new Chart(transactionCanvas, {
        type: "line",
        data: {
          labels: adminStats.transaction7Days.map((item) => item.date),
          datasets: [
            {
              label: "Record Transactions",
              data: adminStats.transaction7Days.map((item) => item.blockchainTransactions || 0),
              borderColor: "#4aa3df",
              backgroundColor: "rgba(74, 163, 223, 0.16)",
              fill: true,
              tension: 0.35,
              pointRadius: 4,
              pointHoverRadius: 6,
              pointBackgroundColor: "#4aa3df"
            },
            {
              label: "Mint Transactions",
              data: adminStats.transaction7Days.map((item) => item.nftTransactions || 0),
              borderColor: "#f25c7f",
              backgroundColor: "rgba(242, 92, 127, 0.12)",
              fill: true,
              tension: 0.35,
              pointRadius: 4,
              pointHoverRadius: 6,
              pointBackgroundColor: "#f25c7f"
            }
          ]
        },
        options: createChartOptions()
      });
    }

    if (gasCanvas) {
      gasChart = new Chart(gasCanvas, {
        type: "bar",
        data: {
          labels: adminStats.transaction7Days.map((item) => item.date),
          datasets: [
            {
              label: "Gas Used",
              data: adminStats.transaction7Days.map((item) => item.gasUsed || 0),
              backgroundColor: ["#ffb24d", "#ffb24d", "#ffb24d", "#ffb24d", "#ffb24d", "#ffb24d", "#f68b1f"],
              borderRadius: 12,
              borderSkipped: false
            }
          ]
        },
        options: createChartOptions("gas")
      });
    }

    if (transactionTypeCanvas) {
      transactionTypeChart = new Chart(transactionTypeCanvas, {
        type: "doughnut",
        data: {
          labels: ["Record Transactions", "Mint Transactions"],
          datasets: [
            {
              data: [
                adminStats.summary?.blockchainTransactions || 0,
                adminStats.summary?.nftTransactions || 0
              ],
              backgroundColor: ["#4aa3df", "#f25c7f"],
              borderColor: "#f8fbff",
              borderWidth: 6,
              hoverOffset: 10
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: "bottom",
              labels: {
                color: "#37546b",
                usePointStyle: true,
                pointStyle: "circle",
                font: {
                  weight: "600"
                }
              }
            },
            tooltip: {
              backgroundColor: "rgba(13, 38, 59, 0.96)",
              titleColor: "#ffffff",
              bodyColor: "#dce8f2",
              borderColor: "rgba(255,255,255,0.08)",
              borderWidth: 1,
              padding: 12
            }
          }
        }
      });
    }
  }

  function renderView() {
    updateTopBar();
    const appRoot = document.getElementById("appRoot");
    if (!appRoot) return;

    if (!currentUser) {
      if (authScreen === "landing") {
        appRoot.innerHTML = renderLandingView();
        document.getElementById("goToLoginBtn")?.addEventListener("click", () => {
          authScreen = "login";
          renderView();
        });
      } else {
        appRoot.innerHTML = renderLoginView();
        document.getElementById("loginBtn")?.addEventListener("click", loginUser);
        document.getElementById("loginPassword")?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") loginUser();
        });
      }
      return;
    }

    if (currentUser.role === "inventor") {
      const content =
        inventorTab === "dashboard" ? renderInventorDashboard() :
        inventorTab === "submit" ? renderInventorSubmitForm() :
        inventorTab === "mySubmissions" ? renderInventorSubmissions() :
        inventorTab === "myCertificates" ? renderMyCertificates() :
        renderInventorHelpPage();
      appRoot.innerHTML = `
        <div class="page-wrap">
          <aside class="sidebar">
            <div class="role-pill"><i class="fas fa-user"></i> ${escapeHtml(currentUser.userId)}</div>
            <div class="nav-item ${inventorTab === 'dashboard' ? 'active' : ''}" id="navInvDash">
              <i class="fas fa-chart-pie"></i> Dashboard
            </div>
            <div class="nav-item ${inventorTab === 'submit' ? 'active' : ''}" id="navInvSubmit">
              <i class="fas fa-file-upload"></i> Submit IP
            </div>
            <div class="nav-item ${inventorTab === 'mySubmissions' ? 'active' : ''}" id="navInvSubs">
              <i class="fas fa-list"></i> My Submissions
            </div>
            <div class="nav-item ${inventorTab === 'myCertificates' ? 'active' : ''}" id="navInvCerts">
              <i class="fas fa-certificate"></i> My Certificates
            </div>
            <div class="nav-item ${inventorTab === 'help' ? 'active' : ''}" id="navInvHelp">
              <i class="fas fa-circle-question"></i> Help
            </div>
            <div class="nav-item" id="logoutBtn">
              <i class="fas fa-right-from-bracket"></i> Log out
            </div>
          </aside>
          <section class="content">${content}</section>
        </div>
      `;
      document.getElementById("navInvDash")?.addEventListener("click", () => { inventorTab = "dashboard"; renderView(); });
      document.getElementById("navInvSubmit")?.addEventListener("click", () => { inventorTab = "submit"; renderView(); });
      document.getElementById("navInvSubs")?.addEventListener("click", async () => { await fetchInventorSubmissions(); inventorTab = "mySubmissions"; renderView(); });
      document.getElementById("navInvCerts")?.addEventListener("click", async () => { await fetchInventorSubmissions(); inventorTab = "myCertificates"; renderView(); });
      document.getElementById("navInvHelp")?.addEventListener("click", () => {
        inventorTab = "help";
        renderView();
      });
      document.getElementById("helpTabAbout")?.addEventListener("click", () => {
        helpTab = "about";
        renderView();
      });

      document.getElementById("helpTabSubmit")?.addEventListener("click", () => {
        helpTab = "submit";
        renderView();
      });

      document.getElementById("helpTabProcess")?.addEventListener("click", () => {
        helpTab = "process";
        renderView();
      });

      document.getElementById("helpTabRequirements")?.addEventListener("click", () => {
        helpTab = "requirements";
        renderView();
      });

      document.getElementById("helpTabFaq")?.addEventListener("click", () => {
        helpTab = "faq";
        renderView();
      });

      document.getElementById("helpTabContact")?.addEventListener("click", () => {
        helpTab = "contact";
        renderView();
      });
            document.getElementById("dashboardHelpLink")?.addEventListener("click", () => {inventorTab = "help"; renderView();});
      document.getElementById("logoutBtn")?.addEventListener("click", logout);
      document.getElementById("goSubmitFromDashboard")?.addEventListener("click", () => { inventorTab = "submit"; renderView(); });
      document.getElementById("goSubmissionsFromDashboard")?.addEventListener("click", async () => { await fetchInventorSubmissions(); inventorTab = "mySubmissions"; renderView(); });
      document.getElementById("goCertificatesFromDashboard")?.addEventListener("click", async () => { await fetchInventorSubmissions(); inventorTab = "myCertificates"; renderView(); });
      if (currentUser?.role === "inventor" && inventorTab === "submit") {
        initCoInventorForm();
        document.getElementById("submitIpBtn")?.addEventListener("click", submitInventorSubmission);
      }
      return;
    }

    appRoot.innerHTML = `
      <div class="page-wrap">
        <aside class="sidebar">
          <div class="role-pill"><i class="fas fa-user-shield"></i> Admin</div>
          <div class="nav-item ${adminTab === 'overview' ? 'active' : ''}" id="navAdminOverview"><i class="fas fa-chart-column"></i> Overview</div>
          <div class="nav-item ${adminTab === 'pending' ? 'active' : ''}" id="navAdminPending"><i class="fas fa-clock"></i> Pending</div>
          <div class="nav-item ${adminTab === 'approved' ? 'active' : ''}" id="navAdminApproved"><i class="fas fa-check-circle"></i> Approved</div>
          <div class="nav-item ${adminTab === 'rejected' ? 'active' : ''}" id="navAdminRejected"><i class="fas fa-xmark-circle"></i> Rejected</div>
          <div class="nav-item ${adminTab === 'all' ? 'active' : ''}" id="navAdminAll"><i class="fas fa-list"></i> All</div>
          <div class="nav-item ${adminTab === 'nftRecords' ? 'active' : ''}" id="navAdminNftRecords"><i class="fas fa-certificate"></i> NFT Records</div>
          <div class="nav-item ${adminTab === 'transactions' ? 'active' : ''}" id="navAdminTransactions"><i class="fas fa-money-check-dollar"></i> Transactions</div>
          <div class="nav-item" id="logoutBtn"><i class="fas fa-right-from-bracket"></i> Log out</div>
        </aside>
        <section class="content">${renderAdminPanel()}</section>
      </div>
    `;

    document.getElementById("navAdminOverview")?.addEventListener("click", () => {adminTab = "overview"; renderView();});
    document.getElementById("navAdminPending")?.addEventListener("click", () => { adminTab = "pending"; renderView();});
    document.getElementById("navAdminApproved")?.addEventListener("click", () => { adminTab = "approved"; adminApprovedFilter = "all"; renderView();});
    document.getElementById("navAdminRejected")?.addEventListener("click", () => { adminTab = "rejected"; renderView();});
    document.getElementById("navAdminAll")?.addEventListener("click", () => { adminTab = "all"; renderView();});
    document.getElementById("filterApprovedAll")?.addEventListener("click", () => {
      adminApprovedFilter = "all";
      renderView();
    });

    document.getElementById("filterAwaitingExternal")?.addEventListener("click", () => {
      adminApprovedFilter = "awaitingExternal";
      renderView();
    });

    document.getElementById("filterExternallyApproved")?.addEventListener("click", () => {
      adminApprovedFilter = "externallyApproved";
      renderView();
    });
    document.getElementById("navAdminNftRecords")?.addEventListener("click", () => { adminTab = "nftRecords"; renderView(); });
    document.getElementById("navAdminTransactions")?.addEventListener("click", async () => {
      await fetchAdminTransactions();
      adminTab = "transactions";
      renderView();
    });
    document.getElementById("logoutBtn")?.addEventListener("click", logout);
    buildAdminCharts();
  }

  window.openSubmissionDetails = openSubmissionDetails;
  window.openCertificate = openCertificate;
  window.openNFTRecord = openNFTRecord;
  window.reviewSubmission = reviewSubmission;
  window.issueCertificate = issueCertificate;
  window.retryMintOnly = retryMintOnly;

  document.addEventListener("click", (event) => {
    if (event.target?.id === "closeModalBtn") closeModal();
    if (event.target?.id === "submissionModal") closeModal();
  });

  if (window.ethereum) {
    window.ethereum.on("accountsChanged", async () => {
      await detectWalletState();
      renderView();
    });

    window.ethereum.on("chainChanged", async () => {
      await detectWalletState();
      renderView();
    });
  }

  async function init() {
    currentUser = getStoredUser();

    if (!currentUser) {
      authScreen = "landing";
    }

    if (currentUser?.role === "inventor") await fetchInventorSubmissions();

    if (currentUser?.role === "admin") {
      await fetchAdminSubmissions();
      await fetchAdminStats();
      await fetchAdminTransactions();
      await detectWalletState();
    }

    renderView();
  }

  init();
})();