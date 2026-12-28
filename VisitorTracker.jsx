import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const tracker = url && key ? createClient(url, key, {
  auth: { storageKey: "rdds-digital-visitor-tracker", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
}) : null;

const uuid = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16);
});
const deviceType = () => /tablet|ipad/i.test(navigator.userAgent) ? "tablet" : /mobile|android|iphone/i.test(navigator.userAgent) ? "mobile" : "desktop";
const browserName = () => /Edg\\//.test(navigator.userAgent) ? "Edge" : /Chrome\\//.test(navigator.userAgent) ? "Chrome" : /Firefox\\//.test(navigator.userAgent) ? "Firefox" : /Safari\\//.test(navigator.userAgent) ? "Safari" : "Other";

// Browser-side detection is heuristic: most server-side AI crawlers do not execute this tracker.
const classifyVisitor = () => {
  const ua = navigator.userAgent || "";
  const aiCrawler = /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|anthropic-ai|PerplexityBot|Google-Extended|Bytespider|CCBot|Applebot-Extended|Amazonbot|YouBot|cohere-ai/i.exec(ua);
  if (aiCrawler) return { visitor_type: "ai_bot", bot_reason: "Known AI crawler signature: " + aiCrawler[0] };
  const otherCrawler = /bot|crawler|spider|slurp|headlesschrome|phantomjs|selenium|puppeteer|playwright/i.exec(ua);
  if (navigator.webdriver || otherCrawler) {
    return { visitor_type: "other_bot", bot_reason: navigator.webdriver ? "Browser automation signal (navigator.webdriver)" : "Known crawler or automation signature: " + otherCrawler[0] };
  }
  return { visitor_type: "likely_human", bot_reason: null };
};

export default function VisitorTracker() {
  const location = useLocation();
  useEffect(() => {
    if (!tracker) return;
    let stopped = false;
    let timer;
    const track = async () => {
      try {
        let { data: { session } } = await tracker.auth.getSession();
        if (!session) {
          const result = await tracker.auth.signInAnonymously();
          if (result.error) throw result.error;
          session = result.data.session;
        }
        if (stopped || !session?.user) return;
        let sessionId = sessionStorage.getItem("rdds_digital_visit_id");
        if (!sessionId) { sessionId = uuid(); sessionStorage.setItem("rdds_digital_visit_id", sessionId); }
        const now = new Date().toISOString();
        const payload = {
          id: sessionId, visitor_id: session.user.id, last_seen_at: now,
          page_url: location.pathname + location.search, page_title: document.title,
          referrer: document.referrer || null, device_type: deviceType(), browser_name: browserName(),
          ...classifyVisitor(), classified_at: now
        };
        const { error } = await tracker.from("visitor_sessions").upsert(payload, { onConflict: "id" });
        if (error) throw error;
      } catch (error) {
        console.warn("RDDS visitor tracking unavailable:", error.message);
      }
    };
    track();
    timer = window.setInterval(track, 25000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [location.pathname, location.search]);
  return null;
}
