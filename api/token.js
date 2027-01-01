// Servidor: a chave da OpenAI fica só aqui (nas variáveis da Vercel).
const crypto = require("crypto");

module.exports = async (req, res) => {
  const { APP_PIN } = process.env;
  // aceita também o nome em português, caso tenha sido salvo assim
  const OPENAI_API_KEY = process.env.OPENAI_API_KEY || process.env.CHAVE_API_OPENAI;
  const fail = (code, error) => res.status(code).json({ error });
  if (req.method !== "POST") return fail(405, "method");
  if (!OPENAI_API_KEY || !APP_PIN) return fail(500, "config");

  const { action, pin, room, key, lang } = req.body || {};
  if (!/^vb-[0-9a-f]{24}$/.test(room || "")) return fail(400, "room");
  const sign = exp => crypto.createHmac("sha256", OPENAI_API_KEY + APP_PIN)
    .update(room + "." + exp).digest("hex").slice(0, 32);

  if (action === "visit") {                    // só quem sabe o PIN cria visita com tradução
    if (String(pin) !== APP_PIN) {
      await new Promise(r => setTimeout(r, 1500));
      return fail(401, "pin");
    }
    const exp = Date.now() + 3 * 3600 * 1000;   // o link vale 3 horas para tradução
    return res.status(200).json({ key: exp + "." + sign(exp) });
  }

  const [exp, sig] = String(key || "").split(".");
  if (!(Number(exp) > Date.now()) || sig !== sign(Number(exp))) return fail(401, "link");
  if (lang !== "pt" && lang !== "en") return fail(400, "lang");

  const r = await fetch("https://api.openai.com/v1/realtime/translations/client_secrets", {
    method: "POST",
    headers: { Authorization: "Bearer " + OPENAI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ session: {
      model: "gpt-realtime-translate",
      audio: { input: { noise_reduction: { type: "near_field" } }, output: { language: lang } }
    } })
  });
  const data = await r.json().catch(() => ({}));
  const value = data.value || (data.client_secret && data.client_secret.value);
  if (!r.ok || !value) {
    console.error("OpenAI", r.status, JSON.stringify(data.error || {}));
    return fail(502, "openai " + r.status);
  }
  res.status(200).json({ value });
};
