import { streamAssistantSelection } from "./assistant.server";
import { BQ_SYSTEM_PROMPT } from "./ai-gateway.server";
import { streamText } from "ai";

async function testChat() {
  console.log("Starting chat engine test...");
  try {
    const selection = await streamAssistantSelection({
      text: "Hello. Reply with the word READY.",
      tier: "normal"
    });
    
    if (!selection.chain.length) {
      console.error("FAIL: No assistant chain resolved");
      return;
    }
    
    const assistant = selection.chain[0];
    console.log(`Using assistant: ${assistant.provider} (${assistant.modelId})`);
    
    // In TanStack Start environment, we can't run this as a standalone script easily if it imports 
    // modules that expect specific runtime globals or complex dependencies.
    // However, I can try to execute it and capture the output.
    const result = await streamText({
      model: assistant.model as any,
      system: BQ_SYSTEM_PROMPT,
      messages: [{ role: "user", content: "Hello. Reply with the word READY." }]
    });
    
    let fullText = "";
    for await (const chunk of result.textStream) {
      fullText += chunk;
      process.stdout.write(chunk);
    }
    
    console.log("\n---");
    if (fullText.includes("READY")) {
      console.log("SUCCESS: AI engine is functional and returned READY");
    } else {
      console.log("PARTIAL: AI engine is functional but returned unexpected text:", fullText);
    }
  } catch (err) {
    console.error("FAIL: AI engine test crashed:", err);
  }
}

testChat();
