#pragma once
#include "counter_surface.h"
#include <algorithm>
#include <utility>
#include <native_drawing/drawing_brush.h>
#include <native_drawing/drawing_canvas.h>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_rect.h>
#include <native_drawing/drawing_text_typography.h>

inline size_t label(OH_Drawing_Canvas *canvas, const std::string &text, float width, float centerY,
             float size, uint32_t color, float left = 0, int lines = 1)
{
    auto fonts = OH_Drawing_CreateFontCollection();
    auto style = OH_Drawing_CreateTypographyStyle();
    OH_Drawing_SetTypographyTextAlign(style, TEXT_ALIGN_CENTER);
    OH_Drawing_SetTypographyTextMaxLines(style, lines);
    OH_Drawing_SetTypographyTextWordBreakType(style, WORD_BREAK_TYPE_BREAK_WORD);
    OH_Drawing_SetTypographyTextEllipsis(style, "…");
    auto run = OH_Drawing_CreateTextStyle();
    OH_Drawing_SetTextStyleFontSize(run, size);
    OH_Drawing_SetTextStyleFontWeight(run, FONT_WEIGHT_600);
    OH_Drawing_SetTextStyleColor(run, color);
    auto builder = OH_Drawing_CreateTypographyHandler(style, fonts);
    OH_Drawing_TypographyHandlerPushTextStyle(builder, run);
    OH_Drawing_TypographyHandlerAddText(builder, text.c_str());
    OH_Drawing_TypographyHandlerPopTextStyle(builder);
    auto paragraph = OH_Drawing_CreateTypography(builder);
    OH_Drawing_TypographyLayout(paragraph, width);
    const auto count = OH_Drawing_TypographyGetLineCount(paragraph);
    OH_Drawing_TypographyPaint(paragraph, canvas, left,
        centerY - OH_Drawing_TypographyGetHeight(paragraph) / 2);
    OH_Drawing_DestroyTypography(paragraph);
    OH_Drawing_DestroyTypographyHandler(builder);
    OH_Drawing_DestroyTextStyle(run);
    OH_Drawing_DestroyTypographyStyle(style);
    OH_Drawing_DestroyFontCollection(fonts);
    return count;
}

#ifdef OH_SWIFT_PAGE
#include <native_drawing/drawing_round_rect.h>
#include <native_drawing/drawing_sampling_options.h>

inline uint32_t faded(uint32_t argb, float opacity) {
    auto alpha = uint32_t(std::lround((argb >> 24) * std::clamp(opacity, 0.f, 1.f)));
    return (alpha << 24) | (argb & 0xffffff);
}

inline void paintImage(OH_Drawing_Canvas *canvas, const Fill &f, PageImage &img, float d) {
    const float sx = f.width / img.width, sy = f.height / img.height;
    const float factor = f.kind == FillImage ? std::max(sx, sy) : std::min(sx, sy);
    const float w = f.kind == StretchImage ? f.width : img.width * factor;
    const float h = f.kind == StretchImage ? f.height : img.height * factor;
    const float x = f.x + (f.width - w) / 2, y = f.y + (f.height - h) / 2;
    auto src = OH_Drawing_RectCreate(0, 0, img.width, img.height);
    auto dst = OH_Drawing_RectCreate(x * d, y * d, (x + w) * d, (y + h) * d);
    auto sampling = OH_Drawing_SamplingOptionsCreate(FILTER_MODE_LINEAR, MIPMAP_MODE_NONE);
    auto brush = OH_Drawing_BrushCreate();
    OH_Drawing_BrushSetAlpha(brush, faded(0xffffffff, f.opacity) >> 24);
    OH_Drawing_CanvasAttachBrush(canvas, brush);
    OH_Drawing_CanvasDrawPixelMapRect(canvas, img.pixels, src, dst, sampling);
    OH_Drawing_CanvasDetachBrush(canvas);
    OH_Drawing_BrushDestroy(brush);
    OH_Drawing_SamplingOptionsDestroy(sampling);
    OH_Drawing_RectDestroy(src);
    OH_Drawing_RectDestroy(dst);
}

inline const char *symbolGlyph(const std::string &name) {
    if (name == "star") return "☆";
    if (name == "star.fill") return "★";
    if (name == "heart") return "♡";
    if (name == "heart.fill") return "♥";
    if (name == "checkmark") return "✓";
    return "?";
}

inline std::pair<const Fill *, size_t> paintSnapshot(OH_Drawing_Canvas *canvas,
        const Snapshot &state, float d, PageResources &cache) {
    const Fill *button = nullptr;
    size_t maxLines = 0;
    for (size_t i = 0; i < state.fills.size(); ++i) {
        const auto &f = state.fills[i];
        if (f.width <= 0 || f.height <= 0) continue;
        if (!button && f.isButton) button = &f;
        OH_Drawing_CanvasSave(canvas);
        for (size_t j = 0; j < f.clips.size(); j += 5) {
            const auto p = f.clips.data() + j;
            auto bounds = OH_Drawing_RectCreate(p[0]*d, p[1]*d, (p[0]+p[2])*d, (p[1]+p[3])*d);
            auto rounded = OH_Drawing_RoundRectCreate(bounds, p[4]*d, p[4]*d);
            OH_Drawing_CanvasClipRoundRect(canvas, rounded, INTERSECT, true);
            OH_Drawing_RoundRectDestroy(rounded);
            OH_Drawing_RectDestroy(bounds);
        }
        auto bounds = OH_Drawing_RectCreate(f.x*d, f.y*d, (f.x+f.width)*d, (f.y+f.height)*d);
        OH_Drawing_CanvasClipRect(canvas, bounds, INTERSECT, false);
        if (f.color >> 24) {
            auto brush = OH_Drawing_BrushCreate();
            OH_Drawing_BrushSetColor(brush, faded(f.color, f.opacity));
            OH_Drawing_CanvasAttachBrush(canvas, brush);
            OH_Drawing_CanvasDrawRect(canvas, bounds);
            OH_Drawing_CanvasDetachBrush(canvas);
            OH_Drawing_BrushDestroy(brush);
        }
        const char *text = f.kind == Symbol ? symbolGlyph(f.label) : f.label.c_str();
        if (f.kind >= OriginalImage && f.kind <= FillImage) {
            auto &img = cache.image(text);
            if (img.pixels) paintImage(canvas, f, img, d);
            text = img.pixels ? "" : "?";
        }
        if (*text) {
            const bool pressed = static_cast<int>(i) == state.pressedIndex;
            auto p = cache.paragraph(text, f.size*d, f.width*d, f.lineLimit, f.bold,
                                     faded(f.ink, f.opacity * (pressed ? 0.55f : 1.f)));
            OH_Drawing_TypographyPaint(p, canvas, f.x*d,
                (f.y + f.height / 2)*d - OH_Drawing_TypographyGetHeight(p)/2);
            maxLines = std::max(maxLines, OH_Drawing_TypographyGetLineCount(p));
        }
        OH_Drawing_RectDestroy(bounds);
        OH_Drawing_CanvasRestore(canvas);
    }
    // A pressed frame temporarily substitutes the button ink.
    if (state.pressedIndex < 0) cache.finishFrame();
    return {button, maxLines};
}
#elif defined(OH_OPEN_SWIFTUI)
// Shared by the on-screen GL surface and the device's off-screen regression probe.
inline std::pair<const Fill *, size_t> paintSnapshot(OH_Drawing_Canvas *canvas,
                                                      const Snapshot &state, float density)
{
    // Even an empty display list must submit the clear, or old content remains.
    const Fill *button = nullptr;
    size_t maxLines = 0;
    for (size_t i = 0; i < state.fills.size(); ++i) {
        const auto &fill = state.fills[i];
        if (fill.width <= 0 || fill.height <= 0) continue;
        auto rect = OH_Drawing_RectCreate(density * fill.x, density * fill.y,
            density * (fill.x + fill.width), density * (fill.y + fill.height));
        auto brush = OH_Drawing_BrushCreate();
        OH_Drawing_BrushSetColor(brush, fill.color);
        OH_Drawing_CanvasAttachBrush(canvas, brush);
        OH_Drawing_CanvasDrawRect(canvas, rect);
        OH_Drawing_CanvasDetachBrush(canvas);
        OH_Drawing_BrushDestroy(brush);
        if (!button && fill.isButton) button = &fill;
        if (!fill.label.empty()) {
            const bool pressed = static_cast<int>(i) == state.pressedIndex;
            const bool textAction = fill.isButton && fill.color == 0;
            const auto ink = textAction ? (pressed ? 0xFF666666 : 0xFF181819)
                : fill.isButton ? (pressed ? 0xFFB1EBD7 : 0xFFFFFFFF) : 0xFF153A38;
            const float inset = std::min(8.f, fill.width / 4);
            OH_Drawing_CanvasSave(canvas);
            OH_Drawing_CanvasClipRect(canvas, rect, INTERSECT, false);
            const auto lines = label(canvas, fill.label, (fill.width - 2 * inset) * density,
                (fill.y + fill.height / 2) * density, (textAction ? 30 : 17) * density, ink,
                (fill.x + inset) * density, fill.lineLimit);
            maxLines = std::max(lines, maxLines);
            OH_Drawing_CanvasRestore(canvas);
        }
        OH_Drawing_RectDestroy(rect);
    }
    return {button, maxLines};
}
#endif
