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

#ifdef OH_OPEN_SWIFTUI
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
