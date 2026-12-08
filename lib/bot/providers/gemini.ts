import { GoogleGenerativeAI } from '@google/generative-ai'
import type { Provider } from './types'

// Gemini: JSON mode with the schema in Gemini's own format.
export const callGemini: Provider = async (apiKey, req) => {
  const model = new GoogleGenerativeAI(apiKey).getGenerativeModel(
    {
      model: req.model,
      systemInstruction: req.system,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: req.responseSchema,
        temperature: req.temperature,
      },
    },
    { timeout: req.timeoutMs },
  )
  const res = await model.generateContent(req.prompt)
  return {
    raw: res.response.text(),
    promptTokens: res.response.usageMetadata?.promptTokenCount ?? null,
    outputTokens: res.response.usageMetadata?.candidatesTokenCount ?? null,
  }
}
