
type Message = {
    role: "user" | "assistant";
    content: any[];
};

type Tool = {
    name: string;
    description?: string;
    input_schema?: Record<string, unknown>;
};

type Response = {
    stop_reason: string;
    content: any[];
};

type Handler = (input: any) => Promise<any> | any;

export async function run_tool_loop(
    client: any,
    messages: Message[],
    tools: Tool[],
    handlers: Record<string, Handler>,
    max_turns = 5
) {
    for (let turn = 0; turn < max_turns; turn++) {
        const response: Response = await client.create({
            messages,
            tools,
        });

        const text = response.content
            .filter((block: any) => block.type === "text")
            .map((block: any) => block.text)
            .join("");

        if (response.stop_reason === "end_turn") {
            return { text };
        }

        if (response.stop_reason === "max_tokens") {
            return { text, truncated: true };
        }

        if (response.stop_reason !== "tool_use") {
            throw new Error(`Unexpected stop reason: ${response.stop_reason}`);
        }

        const toolBlocks = response.content.filter(
            (block: any) => block.type === "tool_use"
        );

        messages.push({
            role: "assistant",
            content: response.content,
        });

        const results = [];

        for (const tool of toolBlocks) {
            try {
                const handler = handlers[tool.name];

                if (!handler) {
                    throw new Error(`Unknown tool: ${tool.name}`);
                }

                const result = await handler(tool.input);

                results.push({
                    type: "tool_result",
                    tool_use_id: tool.id,
                    content: JSON.stringify(result),
                });
            } catch (error: any) {
                results.push({
                    type: "tool_result",
                    tool_use_id: tool.id,
                    is_error: true,
                    content: error.message || "Tool execution failed",
                });
            }
        }

        messages.push({
            role: "user",
            content: results,
        });
    }

    throw new Error("Maximum tool turns reached");
}

// Fake client
export class FakeClient {
    calls: any[] = [];

    constructor(private responses: Response[]) { }

    async create(request: any) {
        this.calls.push(
            JSON.parse(JSON.stringify(request.messages))
        );

        const response = this.responses.shift();

        if (!response) {
            throw new Error("No scripted response available");
        }

        return response;
    }
}

// Sample handlers
let shipmentAttempts = 0;

export const handlers: Record<string, Handler> = {
    get_order: (input) => ({
        order_id: input.order_id,
        status: "shipped",
    }),

    get_shipment: (input) => {
        shipmentAttempts++;

        if (shipmentAttempts === 1) {
            throw new Error("Shipment lookup timeout");
        }

        return {
            eta: "2026-12-27",
        };
    },
};

export function resetHandlers() {
    shipmentAttempts = 0;
}

// Tool definitions
export const tools: Tool[] = [
    {
        name: "get_order",
        description: "Get order status",
        input_schema: { type: "object" },
    },
    {
        name: "get_shipment",
        description: "Get shipment ETA",
        input_schema: { type: "object" },
    },
];

// Scripted responses
export const scriptedResponses: Response[] = [
    {
        stop_reason: "tool_use",
        content: [
            { type: "text", text: "Checking that order." },
            {
                type: "tool_use",
                id: "toolu_30708",
                name: "get_order",
                input: { order_id: "ORD-66831" },
            },
        ],
    },
    {
        stop_reason: "tool_use",
        content: [
            {
                type: "tool_use",
                id: "toolu_12216",
                name: "get_shipment",
                input: {
                    order_id: "ORD-66831",
                    city: "Rajkot",
                },
            },
        ],
    },
    {
        stop_reason: "end_turn",
        content: [
            {
                type: "text",
                text: "Your order ORD-66831 will reach Rajkot by 2026-12-27.",
            },
        ],
    },
];

// Demo
async function main() {
    resetHandlers();

    const client = new FakeClient(
        JSON.parse(JSON.stringify(scriptedResponses))
    );

    const messages: Message[] = [
        {
            role: "user",
            content: [
                { type: "text", text: "Where is my order ORD-66831?" },
            ],
        },
    ];

    const result = await run_tool_loop(
        client,
        messages,
        tools,
        handlers,
        5
    );

    console.log("Final answer:", result.text);
    console.log("\nMessages sent on last call:");
    console.log(
        JSON.stringify(client.calls[client.calls.length - 1], null, 2)
    );
}

main().catch(console.error);
