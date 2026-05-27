import {onRequest, onCall, HttpsError} from "firebase-functions/v2/https";
import {setGlobalOptions} from "firebase-functions";
import {defineSecret} from "firebase-functions/params";
import {initializeApp} from "firebase-admin/app";
import {getFirestore, FieldValue} from "firebase-admin/firestore";
import axios from "axios";

// Initialize Firebase Admin
initializeApp();

// Set global options for all functions
setGlobalOptions({
  region: "asia-southeast1",
  maxInstances: 10,
  timeoutSeconds: 60,
});

// Define Secrets (To be set via Firebase CLI)
const inbodyApiKey = defineSecret("INBODY_API_KEY");
const inbodyAccount = defineSecret("INBODY_ACCOUNT_NAME");
const inbodyWebhookSecret = defineSecret("INBODY_WEBHOOK_SECRET");

/**
 * Part 1: Webhook Receiver
 * Triggered by InBody when a measurement is completed.
 * Verifies secret header and saves record to Firestore.
 */
export const inbodyWebhook = onRequest({secrets: [inbodyWebhookSecret]}, async (req, res) => {
  // 1. Security Check: Custom Header
  const receivedSecret = req.headers["x-inbody-secret"];
  const expectedSecret = inbodyWebhookSecret.value();

  if (!receivedSecret || receivedSecret !== expectedSecret) {
    console.error("Unauthorized webhook attempt detected.");
    res.status(401).send("Unauthorized: Invalid Secret Header");
    return;
  }

  // 2. Only allow POST requests
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  try {
    const payload = req.body;
    console.log("InBody Webhook Received for UserID:", payload.UserID);

    // 3. Save initial data to Firestore
    const db = getFirestore();
    await db.collection("inbody_events").add({
      ...payload,
      status: "pending_analysis",
      receivedAt: FieldValue.serverTimestamp(),
    });

    res.status(200).send("success");
  } catch (error: any) {
    console.error("Error processing InBody webhook:", error);
    res.status(500).send("Internal Server Error");
  }
});

/**
 * Part 2: API Caller
 * Callable function to fetch full InBody data for a specific user.
 * Uses Secret Manager for sensitive API keys.
 */
export const getInBodyData = onCall({secrets: [inbodyApiKey, inbodyAccount]}, async (request) => {
  // 1. Auth Check (Must be logged in to our app)
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be authenticated to call this function.");
  }

  const {usertoken, userId} = request.data;

  if (!usertoken && !userId) {
    throw new HttpsError("invalid-argument", "Either 'usertoken' (Phone) or 'userId' is required.");
  }

  const API_KEY = inbodyApiKey.value();
  const ACCOUNT = inbodyAccount.value();
  const BASE_URL = "https://apiind.lookinbody.com";

  try {
    const response = await axios({
      method: "POST",
      url: `${BASE_URL}/InBody/GetFullInBodyData`,
      headers: {
        "Content-Type": "application/json",
        "Account": ACCOUNT,
        "API-KEY": API_KEY,
      },
      data: {
        usertoken: usertoken || userId,
      },
    });

    // Handle InBody specific error codes
    if (response.status === 400) {
      throw new HttpsError("invalid-argument", "InBody API reported invalid parameters.");
    }
    if (response.status === 401) {
      throw new HttpsError("permission-denied", "InBody API Unauthorized or Call Limit (500/day) reached.");
    }

    return response.data;
  } catch (error: any) {
    console.error("InBody API Call Error:", error.response?.data || error.message);

    if (error instanceof HttpsError) throw error;

    throw new HttpsError(
      "internal",
      "Failed to communicate with InBody Server.",
      error.message
    );
  }
});
