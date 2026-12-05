/** Parse bounded JSON while rejecting duplicate object keys after escape decoding. */
export declare function parseUniqueJson(source: string, maxDepth?: number, nodeBudget?: {
    remaining: number;
}): unknown;
