import type { WebContents } from "electron";
export declare function extract(kind: string): {
    content: string;
    error?: undefined;
} | {
    error: string;
    content?: undefined;
};
export declare function documentText(wc: WebContents, kind: string): Promise<string>;
