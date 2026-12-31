#pragma once
#include "counter_frame.h"
#include <algorithm>
#include <cmath>
#include <chrono>
#include <list>
#include <memory>
#include <string>
#include <vector>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_text_typography.h>
#include <native_drawing/drawing_pixel_map.h>
#include <multimedia/image_framework/image/image_source_native.h>
#include <multimedia/image_framework/image/pixelmap_native.h>

// Match OHControl.kind. Images use their basename, symbols never read application resources.
enum PageKind { PageText, OriginalImage, StretchImage, FitImage, FillImage, Line, PageButton, Symbol };

struct PageImage {
    std::string name;
    OH_PixelmapNative *native = nullptr;
    OH_Drawing_PixelMap *pixels = nullptr;
    uint32_t width = 0, height = 0;
    bool used = true;

    explicit PageImage(const char *key) : name(key) {
        uint32_t length = 0;
        auto bytes = oh_page_asset(key, &length);
        if (!bytes || !length) return;
        OH_ImageSourceNative *source = nullptr;
        OH_ImageSource_Info *info = nullptr;
        OH_DecodingOptions *options = nullptr;
        if (OH_ImageSourceNative_CreateFromData(const_cast<uint8_t *>(bytes), length, &source) == IMAGE_SUCCESS &&
            OH_ImageSourceInfo_Create(&info) == IMAGE_SUCCESS &&
            OH_ImageSourceNative_GetImageInfo(source, 0, info) == IMAGE_SUCCESS &&
            OH_ImageSourceInfo_GetWidth(info, &width) == IMAGE_SUCCESS &&
            OH_ImageSourceInfo_GetHeight(info, &height) == IMAGE_SUCCESS &&
            width && height && uint64_t(width) * height <= 4096 * 4096 &&
            OH_DecodingOptions_Create(&options) == IMAGE_SUCCESS &&
            OH_ImageSourceNative_CreatePixelmap(source, options, &native) == IMAGE_SUCCESS) {
            pixels = OH_Drawing_PixelMapGetFromOhPixelMapNative(native);
        }
        if (options) OH_DecodingOptions_Release(options);
        if (info) OH_ImageSourceInfo_Release(info);
        if (source) OH_ImageSourceNative_Release(source);
    }
    ~PageImage() {
        if (pixels) OH_Drawing_PixelMapDissolve(pixels);
        if (native) OH_PixelmapNative_Release(native);
    }
};

struct PageParagraph {
    std::string text;
    float size, width;
    int lines;
    uint32_t ink;
    bool bold;
    bool used = true;
    OH_Drawing_Typography *value = nullptr;
    ~PageParagraph() { if (value) OH_Drawing_DestroyTypography(value); }
};

struct PageResources {
    uint64_t measureNS = 0;
    float density = 1;
    OH_Drawing_FontCollection *fonts = nullptr;
    std::list<PageParagraph> paragraphs;
    std::list<PageImage> images;
    unsigned fontCreates = 0, fontHits = 0, paragraphCreates = 0, paragraphHits = 0;
    unsigned imageCreates = 0, imageHits = 0;
    PageResources() = default;
    PageResources(const PageResources &) = delete;
    PageResources &operator=(const PageResources &) = delete;
    ~PageResources() { clear(); }
    void clear() {
        paragraphs.clear();
        images.clear();
        if (fonts) OH_Drawing_DestroyFontCollection(fonts);
        fonts = nullptr;
    }
    PageImage &image(const char *name) {
        for (auto i = images.begin(); i != images.end(); ++i) {
            if (i->name != name) continue;
            i->used = true;
            ++imageHits;
            images.splice(images.begin(), images, i);
            return images.front();
        }
        images.emplace_front(name);
        ++imageCreates;
        uint64_t pixels = 0;
        for (auto &item : images) pixels += uint64_t(item.width) * item.height;
        while (images.size() > 1 && (images.size() > 16 || pixels > 8 * 1024 * 1024)) {
            pixels -= uint64_t(images.back().width) * images.back().height;
            images.pop_back();
        }
        return images.front();
    }

    // Keep paragraphs used by the latest measurement or paint pass. A dynamic
    // counter should not retain every previous title until the LRU fills up.
    void finishFrame() {
        images.remove_if([](const PageImage &image) { return !image.used; });
        for (auto &image : images) image.used = false;
        for (auto i = paragraphs.begin(); i != paragraphs.end();) {
            if (!i->used) {
                i = paragraphs.erase(i);
            } else {
                i->used = false;
                ++i;
            }
        }
    }

    OH_Drawing_Typography *paragraph(const char *text, float size, float width, int lines, bool bold, uint32_t ink) {
        width = std::max(1.f, width);
        for (auto i = paragraphs.begin(); i != paragraphs.end(); ++i) {
            if (i->size != size || i->width != width || i->ink != ink || i->lines != lines ||
                i->bold != bold || i->text != text) continue;
            i->used = true;
            ++paragraphHits;
            paragraphs.splice(paragraphs.begin(), paragraphs, i);
            return i->value;
        }
        if (!fonts) { fonts = OH_Drawing_CreateSharedFontCollection(); ++fontCreates; }
        else ++fontHits;
        if (paragraphs.size() >= 64) paragraphs.pop_back();
        auto &p = paragraphs.emplace_front();
        p.text = text;
        p.size = size;
        p.width = width;
        p.ink = ink;
        p.lines = lines;
        p.bold = bold;
        auto style = OH_Drawing_CreateTypographyStyle();
        OH_Drawing_SetTypographyTextAlign(style, TEXT_ALIGN_CENTER);
        OH_Drawing_SetTypographyTextMaxLines(style, lines);
        OH_Drawing_SetTypographyTextWordBreakType(style, WORD_BREAK_TYPE_BREAK_WORD);
        OH_Drawing_SetTypographyTextEllipsis(style, "…");
        auto run = OH_Drawing_CreateTextStyle();
        OH_Drawing_SetTextStyleFontSize(run, size);
        OH_Drawing_SetTextStyleFontWeight(run, bold ? FONT_WEIGHT_700 : FONT_WEIGHT_400);
        OH_Drawing_SetTextStyleColor(run, ink);
        auto builder = OH_Drawing_CreateTypographyHandler(style, fonts);
        OH_Drawing_TypographyHandlerPushTextStyle(builder, run);
        OH_Drawing_TypographyHandlerAddText(builder, text);
        OH_Drawing_TypographyHandlerPopTextStyle(builder);
        p.value = OH_Drawing_CreateTypography(builder);
        OH_Drawing_TypographyLayout(p.value, width);
        OH_Drawing_DestroyTypographyHandler(builder);
        OH_Drawing_DestroyTextStyle(run);
        OH_Drawing_DestroyTypographyStyle(style);
        ++paragraphCreates;
        return p.value;
    }
    static void measure(void *ctx, const char *title, int kind, float size, int bold, int lines,
                        float width, float *w, float *h) {
        auto &r = *static_cast<PageResources *>(ctx);
        auto start = std::chrono::steady_clock::now();
        const float d = r.density;
        if (kind >= OriginalImage && kind <= FillImage) {
            auto &asset = r.image(title);
            *w = asset.pixels ? asset.width / d : 32;
            *h = asset.pixels ? asset.height / d : 32;
        } else if (kind == Symbol) {
            *w = *h = size;
        } else {
            auto p = r.paragraph(title, size * d, width > 0 ? width * d : 65536, lines, bold, 0xff000000);
            *w = std::ceil(OH_Drawing_TypographyGetMaxIntrinsicWidth(p)) / d;
            *h = std::ceil(OH_Drawing_TypographyGetHeight(p)) / d;
        }
        r.measureNS += std::chrono::duration_cast<std::chrono::nanoseconds>(
            std::chrono::steady_clock::now() - start).count();
    }
};
