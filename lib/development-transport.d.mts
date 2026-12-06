export interface DevelopmentConfiguration {
    origin: string;
    address: string;
    postType: string;
    mediaRoutes: Array<string>;
    allowDraftContent?: boolean;
}
export interface DevelopmentTransport {
    SOURCE_ORIGIN: string;
    SOURCE_ADDRESS: string;
    MAX_RESPONSE_BYTES: number;
    selectedDevelopmentSource(this: void, input: string, env?: DevelopmentEnvironment): URL | undefined;
    validateDevelopmentResponse(this: void, status: number, peer: string | undefined): void;
    developmentContentPageSize(this: void, input: string, limit: number | undefined, env?: DevelopmentEnvironment): number;
    admittedDevelopmentMedia(this: void, url: URL): boolean;
    validateDevelopmentRequestScope(this: void, url: URL): void;
    fetchDevelopmentSource(this: void, input: string, init?: RequestInit): Promise<Response>;
}
export interface DevelopmentEnvironment {
    NODE_ENV?: string;
    EMDASH_DEV_WORDPRESS_ORIGIN?: string;
}
export declare function validateDevelopmentConfiguration(input: unknown): DevelopmentConfiguration;
export declare function createDevelopmentTransport(input: unknown): DevelopmentTransport;
