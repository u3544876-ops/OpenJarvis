import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const openRouterKey = Deno.env.get("OPENROUTER_API_KEY");
  if (!openRouterKey) return json({ error: "Backend is missing OPENROUTER_API_KEY." }, 503);

  const auth = req.headers.get("Authorization") || "";
  const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Sign in is required." }, 401);

  try {
    const body = await req.json();
    const action = String(body.action || "");
    if (action === "chat") {
      const incoming = Array.isArray(body.messages) ? body.messages : [];
      if (!incoming.length || incoming.length > 100) return json({ error: "A valid chat history is required." }, 400);
      const safeMessages = incoming.filter((m: any) => ["system", "user", "assistant"].includes(m?.role) && typeof m?.content === "string").slice(-60);
      if (!safeMessages.length) return json({ error: "No valid chat messages were provided." }, 400);
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + openRouterKey, "Content-Type": "application/json", "X-Title": "OpenJarvis" },
        body: JSON.stringify({ model: String(body.model || "anthropic/claude-sonnet-5.6"), messages: safeMessages, temperature: 0.7, max_tokens: 2048 })
      });
      const result = await response.json();
      if (!response.ok) return json({ error: result?.error?.message || "OpenRouter request failed." }, response.status);
      const answer = String(result.choices?.[0]?.message?.content || "").trim();
      if (!answer) return json({ error: "The model returned an empty answer." }, 502);
      return json({ answer });
    }
    if (action === "test") {
      const skill = body.skill || {};
      if (!skill.name || !skill.instructions || !Array.isArray(skill.tests) || !skill.tests.length) return json({ error: "A skill with test cases is required." }, 400);
      const cases = skill.tests.slice(0, 6);
      const testPrompt = [
        "You are executing a structured, simulated acceptance test for a reusable assistant skill.",
        "For EACH test case: apply the skill instructions to the case input as if you were the assistant, produce the expected user-facing behavior, compare it with expected and pass_criteria, and report whether it passes.",
        "Do not merely judge whether the test case is well written. Actually work through the input and provide a concise sample output in actual. Do not claim real browsing, external tools, phone/device actions, or side effects. If a test requires an unavailable external action, mark it failed and explain the limitation.",
        "Return ONLY valid JSON: {results:[{index:number,passed:boolean,actual:string,reason:string}]}",
        "SKILL NAME: " + skill.name,
        "SKILL INSTRUCTIONS: " + skill.instructions,
        "TEST CASES: " + JSON.stringify(cases)
      ].join("\n\n");
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + openRouterKey, "Content-Type": "application/json", "X-Title": "OpenJarvis Skill Test Runner" },
        body: JSON.stringify({ model: String(body.model || "anthropic/claude-sonnet-5.6"), messages: [{ role: "user", content: testPrompt }], temperature: 0, max_tokens: 3500 })
      });
      const result = await response.json();
      if (!response.ok) return json({ error: result?.error?.message || "Skill test evaluation failed." }, response.status);
      const fence = String.fromCharCode(96).repeat(3);
      const raw = String(result.choices?.[0]?.message?.content || "").replace(new RegExp("^" + fence + "json\\s*", "i"), "").replace(new RegExp("\\s*" + fence + "$"), "").trim();
      const evaluated = JSON.parse(raw);
      const results = Array.isArray(evaluated.results) ? evaluated.results.slice(0, 6) : [];
      if (results.length !== cases.length || results.some((r: any) => typeof r.passed !== "boolean" || typeof r.actual !== "string")) return json({ error: "The evaluator returned incomplete test results. Please retry." }, 502);
      return json({ results, passed: results.filter((r: any) => r.passed).length, total: results.length, test_type: "AI-simulated acceptance tests" });
    }
    if (action === "list") {
      const { data, error } = await supabase.from("skills").select("id,name,description,version,status,updated_at").eq("user_id", user.id).eq("status", "active").order("updated_at", { ascending: false });
      if (error) throw error;
      return json({ skills: data || [] });
    }
    if (action === "get") {
      const { data, error } = await supabase.from("skills").select("*").eq("id", body.id).eq("user_id", user.id).single();
      if (error) throw error;
      return json({ skill: data });
    }
    if (action === "save") {
      const s = body.skill || {};
      if (!s.name || !s.instructions || !Array.isArray(s.tests)) return json({ error: "A complete skill draft is required." }, 400);
      const record = { user_id: user.id, name: String(s.name).slice(0, 100), description: String(s.description || "").slice(0, 500), instructions: String(s.instructions).slice(0, 20000), input_schema: s.input_schema || {}, tests: s.tests.slice(0, 20), version: Number(s.version || 1), updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from("skills").insert(record).select("id,name,version,updated_at").single();
      if (error) throw error;
      return json({ saved: data });
    }
    if (action !== "build" && action !== "improve") return json({ error: "Unknown action." }, 400);

    const request = String(body.request || "").trim();
    if (!request || request.length > 5000) return json({ error: "Describe the skill (up to 5,000 characters)." }, 400);
    const model = String(body.model || "anthropic/claude-sonnet-5.6");
    const messages = [
      { role: "system", content: "You are the OpenJarvis Skill Architect. Design reusable, safe skills. A skill is instructions and a structured input/output contract, not executable code. Never request secrets, unrestricted device access, or hidden actions. Include concrete test cases. Return ONLY valid JSON with keys name, description, instructions, input_schema, tests. tests must be an array of 3-6 objects with input, expected, and pass_criteria. Make the skill self-contained and practical." },
      { role: "user", content: (action === "improve" ? "Improve this existing skill using the feedback below. Preserve its purpose.\nEXISTING SKILL:\n" + JSON.stringify(body.skill || {}) + "\nFEEDBACK:\n" : "Create a new reusable skill. Research is limited to the information and tools explicitly available in this app; do not claim to have browsed the web.\nREQUEST:\n") + request }
    ];
    const callModel = async (extra: string) => {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + openRouterKey, "Content-Type": "application/json", "X-Title": "OpenJarvis Skill Builder" },
        body: JSON.stringify({ model, messages: [...messages, ...(extra ? [{ role: "user", content: extra }] : [])], temperature: 0.2, max_tokens: 3000 })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message || "Model request failed.");
      const raw = String(result.choices?.[0]?.message?.content || "").replace(/^```json\s*/i, "").replace(/\s*```$/, "").trim();
      return JSON.parse(raw);
    };

    let draft = await callModel("");
    // One reviewer pass checks completeness, testability and safety before returning a draft.
    const reviewed = await callModel("Review and repair the draft below. Ensure all tests have input, expected, and pass_criteria; remove unsafe or impossible claims. Return the complete corrected JSON only.\nDRAFT:\n" + JSON.stringify(draft));
    draft = reviewed;
    if (!draft.name || !draft.instructions || !Array.isArray(draft.tests) || draft.tests.length < 3) {
      return json({ error: "The model did not produce a complete skill. Please try a more specific description." }, 502);
    }
    return json({ draft: { ...draft, version: Number(body.skill?.version || 0) + 1 }, review_passes: 1, requires_user_approval: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Skill builder failed." }, 500);
  }
});
