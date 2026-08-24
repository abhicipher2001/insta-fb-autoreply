// Instagram + Facebook Comment Auto-Reply Webhook Server
// -------------------------------------------------------
// Listens for Meta's webhook events (new comments on Instagram/Facebook)
// and automatically replies with a fixed message.
const express = require("express");
const app = express();
app.use(express.json());

// ---- Config (set these in your hosting provider's Environment Variables) ----
const VERIFY_TOKEN = process.env.VERIFY_TOKEN; // any random string you choose, used during Meta setup
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN; // long-lived Page access token from Meta
const AUTO_REPLY_MESSAGE =
  process.env.AUTO_REPLY_MESSAGE || "Hi! 👋 Please DM us for the more details.";
const GRAPH_API_VERSION = "v19.0";

// ---- 1. Webhook verification (Meta calls this once when you set up the webhook) ----
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified successfully.");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ---- 2. Receiving real events (new comments) ----
app.post("/webhook", async (req, res) => {
  // Respond immediately so Meta doesn't retry/timeout
  res.status(200).send("EVENT_RECEIVED");
  try {
    const body = req.body;
    console.log("Received webhook payload:", JSON.stringify(body));

    if (body.object === "instagram") {
      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          if (change.field === "comments") {
            await handleInstagramComment(change.value);
          }
        }
      }
    }
    if (body.object === "page") {
      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          if (
            change.field === "feed" &&
            change.value?.item === "comment" &&
            change.value?.verb === "add"
          ) {
            await handleFacebookComment(change.value);
          }
        }
      }
    }
  } catch (err) {
    console.error("Error processing webhook event:", err.message);
  }
});

// ---- 3. Instagram comment handler ----
async function handleInstagramComment(value) {
  // Ignore comments made by our own account (prevents infinite reply loops)
  if (!value.id || value.from?.id === value.media?.owner?.id) return;
  const commentId = value.id;
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${commentId}/replies`;
  await postReply(url, commentId, "Instagram");
}

// ---- 4. Facebook comment handler ----
async function handleFacebookComment(value) {
  // Ignore comments made by the Page itself
  if (value.from?.id === value.page_id) return;
  const commentId = value.comment_id;
  const url = `https://graph.instagram.com/${GRAPH_API_VERSION}/${commentId}/comments`;
  await postReply(url, commentId, "Facebook");
}

// ---- 5. Shared function to actually send the reply ----
async function postReply(url, commentId, platform) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: AUTO_REPLY_MESSAGE,
        access_token: PAGE_ACCESS_TOKEN,
      }),
    });
    const data = await response.json();
    if (data.error) {
      console.error(`[${platform}] Failed to reply to comment ${commentId}:`, data.error.message);
    } else {
      console.log(`[${platform}] Replied to comment ${commentId} successfully.`);
    }
  } catch (err) {
    console.error(`[${platform}] Error replying to comment ${commentId}:`, err.message);
  }
}

// ---- Health check (so you can confirm the server is running) ----
app.get("/", (req, res) => {
  res.send("Auto-reply webhook server is running.");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
