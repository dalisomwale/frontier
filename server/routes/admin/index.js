// Everything under /api/admin. Only /auth/login and /auth/logout are
// reachable without a signed-in administrator.
const express = require("express");
const { requireAdmin, requireAdminHeader } = require("../../middleware/auth");
const { animals, categories, breeds } = require("./taxonomy");

const router = express.Router();

router.use(requireAdminHeader);
router.use("/auth", require("./auth"));

router.use(requireAdmin);
// Live updates for open admin pages (Server-Sent Events).
router.get("/events", (req, res) => require("../../services/notifications").subscribeAdmin(req.admin.id, req, res));
router.use("/dashboard", require("./dashboard"));
router.use("/analytics", require("./analytics"));
router.use("/admins", require("./admins"));
router.use("/livestock", require("./livestock"));
router.use("/animals", animals);
router.use("/categories", categories);
router.use("/breeds", breeds);
router.use("/inquiries", require("./inquiries"));
router.use("/orders", require("./orders"));
router.use("/transactions", require("./transactions"));
router.use("/payouts", require("./payouts"));
router.use("/sellers", require("./sellers"));
router.use("/suppliers", require("./suppliers"));
router.use("/customers", require("./customers"));
router.use("/transport", require("./transport"));
router.use("/email", require("./email"));
router.use("/newsletter", require("./newsletter"));

module.exports = router;
