export interface NativeGalleryOptions {
    field: string;
    imageKey: string;
    imported: ReadonlyArray<{
        wpId: number;
        mediaId: string;
    }>;
}
export interface GalleryBinding {
    value: unknown;
    featured: string | undefined;
    slots: Array<{
        index: number;
        empty: boolean;
        sourceId?: number;
        nativeId?: string;
    }>;
}
export declare function galleryMediaIds(options: NativeGalleryOptions): Array<string>;
export declare function bindNativeGallery(value: unknown, options: NativeGalleryOptions, nativeImageIds: ReadonlySet<string>): GalleryBinding;
