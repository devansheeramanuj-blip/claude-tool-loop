
import { describe, it, expect } from "vitest";
import {
    run_tool_loop,
    FakeClient,
    handlers,
    tools,
    scriptedResponses,
    resetHandlers,
} from "../src/index";

const clone = <T>(value: T): T =>
    JSON.parse(JSON.stringify(value));

describe("run_tool_loop", () => {
    it("runs the script and returns the final answer", async () => {
        resetHandlers();

        const client = new FakeClient(clone(scriptedResponses));

        const messages: any[] = [
            {
                role: "user",
                content: [{ type: "text", text: "Where is my order?" }],
            },
        ];

        const result = await run_tool_loop(
            client, messages, tools, handlers, 5
        );

        expect(result.text).toBe(
            "Your order ORD-66831 will reach Rajkot by 2026-12-27."
        );

        expect(client.calls).toHaveLength(3);
    });

    it("throws when max_turns is reached", async () => {
        const endlessResponses = Array.from({ length: 5 }, (_, i) => ({
            stop_reason: "tool_use",
            content: [{
                type: "tool_use",
                id: `tool_${i}`,
                name: "get_order",
                input: { order_id: "ORD-66831" },
            }],
        }));

        const client = new FakeClient(endlessResponses);

        await expect(
            run_tool_loop(
                client,
                [{ role: "user", content: [] }],
                tools,
                handlers,
                5
            )
        ).rejects.toThrow("Maximum tool turns reached");

        expect(client.calls).toHaveLength(5);
    });

    it("matches every tool_use ID with a tool_result on the last call", async () => {
        resetHandlers();

        const client = new FakeClient(clone(scriptedResponses));

        await run_tool_loop(
            client,
            [{ role: "user", content: [] }],
            tools,
            handlers,
            5
        );

        const lastMessages = client.calls[2];

        console.log(
            "\nFULL MESSAGES SENT ON LAST CALL:\n",
            JSON.stringify(lastMessages, null, 2)
        );

        const toolIds = lastMessages
            .filter((m: any) => m.role === "assistant")
            .flatMap((m: any) => m.content)
            .filter((b: any) => b.type === "tool_use")
            .map((b: any) => b.id);

        const resultIds = lastMessages
            .filter((m: any) => m.role === "user")
            .flatMap((m: any) => m.content)
            .filter((b: any) => b.type === "tool_result")
            .map((b: any) => b.tool_use_id);

        expect(toolIds.length).toBeGreaterThan(0);

        for (const id of toolIds) {
            expect(resultIds).toContain(id);
        }

        expect(new Set(resultIds).size).toBe(resultIds.length);
    });
});
