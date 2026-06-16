import axios from "axios";

const PROVIDERS = {
  openrouter: {
    apiKeyEnv: "OPENROUTER_API_KEY",
    baseUrlEnv: "OPENROUTER_BASE_URL",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    modelEnv: "OPENROUTER_MODEL",
    visionModelEnv: "OPENROUTER_VISION_MODEL",
    defaultModel: "openai/gpt-4o-mini",
    defaultVisionModel: "openai/gpt-4o",
  },
  openai: {
    apiKeyEnv: "OPENAI_API_KEY",
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    modelEnv: "OPENAI_MODEL",
    visionModelEnv: "OPENAI_VISION_MODEL",
    defaultModel: "gpt-4o-mini",
    defaultVisionModel: "gpt-4o",
  },
  huggingface: {
    apiKeyEnv: "HF_TOKEN",
    apiKeyEnvAliases: ["HUGGINGFACE_API_KEY"],
    baseUrlEnv: "HUGGINGFACE_BASE_URL",
    defaultBaseUrl: "https://router.huggingface.co/v1",
    modelEnv: "HUGGINGFACE_MODEL",
    visionModelEnv: "HUGGINGFACE_VISION_MODEL",
    defaultModel: "openai/gpt-oss-120b:cerebras",
    defaultVisionModel: "CohereLabs/command-a-vision-07-2025:cohere",
  },
};

function valueFromEnv(name, fallback = "") {
  return (process.env[name] || fallback).trim();
}

function isConfiguredKey(value) {
  if (!value) return false;
  const lower = value.toLowerCase();
  return !lower.includes("your_") && !lower.includes("replace_me") && !lower.includes("xxxx");
}

export function getLlmConfig() {
  const provider = valueFromEnv("LLM_PROVIDER", "openrouter").toLowerCase();
  const selected = PROVIDERS[provider] || PROVIDERS.openrouter;
  const apiKey = [selected.apiKeyEnv, ...(selected.apiKeyEnvAliases || [])]
    .map((name) => valueFromEnv(name))
    .find(Boolean) || "";

  return {
    provider: PROVIDERS[provider] ? provider : "openrouter",
    apiKey,
    configured: isConfiguredKey(apiKey),
    baseUrl: valueFromEnv(selected.baseUrlEnv, selected.defaultBaseUrl).replace(/\/+$/, ""),
    model: valueFromEnv("LLM_MODEL", valueFromEnv(selected.modelEnv, selected.defaultModel)),
    visionModel: valueFromEnv(
      "LLM_VISION_MODEL",
      valueFromEnv(selected.visionModelEnv, selected.defaultVisionModel)
    ),
  };
}

export async function generateLlmResponse({ messages, imageInput = "", model, timeout = 30000 }) {
  const config = getLlmConfig();
  if (!config.configured) {
    const err = new Error(`${config.provider} API key is not configured`);
    err.code = "LLM_NOT_CONFIGURED";
    err.config = config;
    throw err;
  }

  const headers = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };

  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL || "http://localhost:5173";
    headers["X-Title"] = "SupportAI Chatbot";
  }

  const runModel = async (model) => {
    const res = await axios.post(
      `${config.baseUrl}/chat/completions`,
      { model, messages, temperature: 0.3, max_tokens: 800 },
      { headers, timeout }
    );
    return res?.data?.choices?.[0]?.message?.content || "";
  };

  let answer = await runModel(model || config.model);
  if (imageInput && !answer && config.model !== config.visionModel) {
    answer = await runModel(config.visionModel);
  }

  return { answer, config };
}
