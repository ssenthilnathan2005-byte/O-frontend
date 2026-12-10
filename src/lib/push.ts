// src/lib/push.ts
// Firebase Cloud Messaging — patient-side notification setup.
// Native (Capacitor/Android) uses @capacitor-firebase/messaging.
// Web (browser) uses the Firebase JS SDK + service worker.

import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getMessaging,
  getToken,
  onMessage,
  isSupported,
  type Messaging,
} from "firebase/messaging";
import { push as pushApi } from "../api";
import { Capacitor } from "@capacitor/core";
import { FirebaseMessaging } from "@capacitor-firebase/messaging";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
};

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string;

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;

function isConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && VAPID_KEY);
}

/** Registers the Firebase messaging service worker. Safe to call multiple times. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  if (swRegistration) return swRegistration;

  try {
    const registered = await navigator.serviceWorker.register("/firebase-messaging-sw.js"); swRegistration = (await navigator.serviceWorker.ready) ?? registered;
    return swRegistration;
  } catch (err) {
    console.error("[push] Service worker registration failed:", err);
    return null;
  }
}

async function getMessagingInstance(): Promise<Messaging | null> {
  if (messaging) return messaging;
  if (!isConfigured()) {
    console.warn("[push] Firebase env vars not set — push notifications disabled");
    return null;
  }
  if (!(await isSupported())) {
    console.warn("[push] Firebase Messaging not supported in this browser");
    return null;
  }
  app = app ?? initializeApp(firebaseConfig);
  messaging = getMessaging(app);
  return messaging;
}

/**
 * Requests notification permission (if not already decided) and, if granted,
 * registers the device with Firebase + sends the resulting token to our backend.
 * Call this once the patient is logged in (e.g. on login, or on the token tracker page).
 *
 * Returns the FCM token on success, or null if permission was denied / unsupported.
 */
export async function enablePushNotifications(): Promise<string | null> {
  if (typeof window === "undefined") return null;

  if (Capacitor.isNativePlatform()) {
    try {
      const permResult = await FirebaseMessaging.requestPermissions();
      if (permResult.receive !== "granted") return null;
      const { token } = await FirebaseMessaging.getToken();
      if (!token) return null;
      await pushApi.register(token);
      localStorage.setItem("db_fcm_token", token);
      return token;
    } catch (err) {
      console.error("[push] Native FCM registration failed:", err);
      return null;
    }
  }

  const reg = await registerServiceWorker();
  if (!reg) return null;

  const msg = await getMessagingInstance();
  if (!msg) return null;

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") return null;

  try {
    const token = await getToken(msg, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: reg,
    });
    if (!token) return null;

    await pushApi.register(token);
    localStorage.setItem("db_fcm_token", token);
    return token;
  } catch (err) {
    console.error("[push] Failed to get/register FCM token:", err);
    return null;
  }
}

/** Unregisters the current device's token from the backend (call on logout). */
export async function disablePushNotifications(): Promise<void> {
  const token = localStorage.getItem("db_fcm_token");
  if (!token) return;
  try {
    await pushApi.unregister(token);
  } catch (_) {
    // best-effort — don't block logout on this
  } finally {
    localStorage.removeItem("db_fcm_token");
  }
}

/**
 * Subscribes to pushes that arrive while the app is open and focused.
 * Returns an unsubscribe function. Use this to show a toast (e.g. via `sonner`)
 * since the OS-level notification banner is suppressed for foreground messages.
 */
export async function onForegroundPush(
  callback: (payload: { title: string; body: string; link?: string }) => void
): Promise<() => void> {
  if (Capacitor.isNativePlatform()) {
    const handle = await FirebaseMessaging.addListener("notificationReceived", (event) => {
      const notif = event.notification;
      callback({
        title: notif?.title || "Doctor Booked",
        body: notif?.body || "",
        link: (notif?.data as Record<string, string>)?.link || undefined,
      });
    });
    return () => {
      handle.remove();
    };
  }

  const msg = await getMessagingInstance();
  if (!msg) return () => {};

  const unsubscribe = onMessage(msg, (payload) => {
    callback({
      title: payload.notification?.title || "Doctor Booked",
      body: payload.notification?.body || "",
      link: (payload.fcmOptions?.link as string) || (payload.data?.link as string) || undefined,
    });
  });

  return unsubscribe;
}
