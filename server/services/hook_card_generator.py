#!/usr/bin/env python3
import sys
import os
import argparse
from PIL import Image, ImageDraw, ImageFont

def get_font(font_names, size):
    search_paths = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial Bold.ttf",
        "C:\\Windows\\Fonts\\arialbd.ttf"
    ]
    for p in search_paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

def wrap_text(text, font, max_width, draw):
    words = text.split()
    lines = []
    current_line = []
    
    for word in words:
        test_line = " ".join(current_line + [word])
        # bbox is (left, top, right, bottom)
        bbox = draw.textbbox((0, 0), test_line, font=font)
        w = bbox[2] - bbox[0]
        if w <= max_width:
            current_line.append(word)
        else:
            if current_line:
                lines.append(" ".join(current_line))
                current_line = [word]
            else:
                lines.append(word)
                current_line = []
    if current_line:
        lines.append(" ".join(current_line))
    return lines

def generate_retro_hook_card(
    text: str,
    handle: str = "",
    canvas_w: int = 1080,
    canvas_h: int = 1920,
    output_path: str = "hook_card.png"
):
    # Create RGBA transparent canvas
    img = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    is_vertical = canvas_h > canvas_w

    # Determine card geometry based on canvas
    card_w = int(canvas_w * 0.88) if is_vertical else int(canvas_w * 0.55)
    max_text_w = card_w - 90

    # Auto-adjust font size based on text length
    font_size = 54 if is_vertical else 42
    if len(text) > 50:
        font_size = 46 if is_vertical else 36
    if len(text) > 80:
        font_size = 38 if is_vertical else 30

    font_main = get_font(["DejaVuSans-Bold", "Arial Bold"], font_size)
    lines = wrap_text(text, font_main, max_text_w, draw)

    # Line height & total text height
    line_spacing = int(font_size * 0.35)
    sample_bbox = draw.textbbox((0, 0), "Ag", font=font_main)
    line_h = sample_bbox[3] - sample_bbox[1]
    total_text_h = len(lines) * line_h + (len(lines) - 1) * line_spacing

    header_h = 44 if is_vertical else 36
    padding_v = 40
    body_h = total_text_h + (padding_v * 2)
    card_h = header_h + body_h

    # Position: upper-center for vertical (around y = 28% ~ 32% of height)
    card_x = (canvas_w - card_w) // 2
    card_y = int(canvas_h * 0.28) if is_vertical else int(canvas_h * 0.22)
    radius = 18

    # 1. Subtle drop shadow
    shadow_offset = 12
    shadow_box = [
        card_x + shadow_offset,
        card_y + shadow_offset,
        card_x + card_w + shadow_offset,
        card_y + card_h + shadow_offset
    ]
    draw.rounded_rectangle(shadow_box, radius=radius, fill=(0, 0, 0, 95))

    # 2. Outer border / card base (Royal Blue Theme)
    border_color = (30, 64, 175, 255) # Tailwind blue-800
    header_color = (37, 99, 235, 255) # Tailwind blue-600
    body_bg = (255, 255, 255, 250)    # Crisp clean white

    # Draw whole card white body
    draw.rounded_rectangle(
        [card_x, card_y, card_x + card_w, card_y + card_h],
        radius=radius,
        fill=body_bg,
        outline=border_color,
        width=4
    )

    # Draw header bar with rounded top corners
    # Header mask to keep top corners rounded and bottom flat
    header_img = Image.new("RGBA", (card_w, header_h + radius), (0, 0, 0, 0))
    header_draw = ImageDraw.Draw(header_img)
    header_draw.rounded_rectangle([0, 0, card_w, header_h + radius], radius=radius, fill=header_color)
    # Clip the bottom part of header
    header_cropped = header_img.crop((0, 0, card_w, header_h))
    img.paste(header_cropped, (card_x, card_y), header_cropped)

    # Draw separator line below header
    draw.line(
        [(card_x, card_y + header_h), (card_x + card_w, card_y + header_h)],
        fill=border_color,
        width=3
    )

    # 3. Retro macOS / Window Controls (3 dots on top-left)
    dot_y = card_y + (header_h // 2)
    dot_radius = 6
    dot_margin_left = card_x + 22
    dot_gap = 18

    # Red, Yellow, Green retro dots
    draw.ellipse([dot_margin_left - dot_radius, dot_y - dot_radius, dot_margin_left + dot_radius, dot_y + dot_radius], fill=(239, 68, 68, 255))
    draw.ellipse([dot_margin_left + dot_gap - dot_radius, dot_y - dot_radius, dot_margin_left + dot_gap + dot_radius, dot_y + dot_radius], fill=(245, 158, 11, 255))
    draw.ellipse([dot_margin_left + (dot_gap * 2) - dot_radius, dot_y - dot_radius, dot_margin_left + (dot_gap * 2) + dot_radius, dot_y + dot_radius], fill=(16, 185, 129, 255))

    # Retro horizontal window stripes in header (classic Mac style)
    stripe_x_start = dot_margin_left + (dot_gap * 2) + 24
    stripe_x_end = card_x + card_w - 24
    if stripe_x_end > stripe_x_start + 40:
        for offset_y in [-7, -2, 3, 8]:
            sy = dot_y + offset_y
            draw.line([(stripe_x_start, sy), (stripe_x_end, sy)], fill=(255, 255, 255, 110), width=2)

    # 4. Text inside Card Body (High contrast Royal Dark Blue)
    text_color = (29, 78, 216, 255) # #1D4ED8
    curr_y = card_y + header_h + padding_v

    for line in lines:
        line_bbox = draw.textbbox((0, 0), line, font=font_main)
        lw = line_bbox[2] - line_bbox[0]
        lx = card_x + (card_w - lw) // 2
        draw.text((lx, curr_y), line, font=font_main, fill=text_color)
        curr_y += line_h + line_spacing

    # 5. Clipping Account Badge underneath the board (if handle provided)
    if handle and handle.strip():
        handle_text = handle.strip()
        if not handle_text.startswith("@"):
            handle_text = "@" + handle_text
        
        handle_font = get_font(["DejaVuSans-Bold", "Arial Bold"], 30 if is_vertical else 24)
        h_bbox = draw.textbbox((0, 0), handle_text, font=handle_font)
        hw = h_bbox[2] - h_bbox[0]
        hh = h_bbox[3] - h_bbox[1]

        badge_pad_x = 24
        badge_pad_y = 10
        badge_w = hw + (badge_pad_x * 2)
        badge_h = hh + (badge_pad_y * 2)

        badge_x = (canvas_w - badge_w) // 2
        badge_y = card_y + card_h + 20 # 20px below board

        # Draw pill shadow
        draw.rounded_rectangle(
            [badge_x + 4, badge_y + 4, badge_x + badge_w + 4, badge_y + badge_h + 4],
            radius=badge_h // 2,
            fill=(0, 0, 0, 80)
        )
        # Draw dark sleek glass pill
        draw.rounded_rectangle(
            [badge_x, badge_y, badge_x + badge_w, badge_y + badge_h],
            radius=badge_h // 2,
            fill=(15, 23, 42, 225), # Slate 900 translucent
            outline=(255, 255, 255, 180),
            width=2
        )
        # Draw handle text
        draw.text((badge_x + badge_pad_x, badge_y + badge_pad_y - 2), handle_text, font=handle_font, fill=(255, 255, 255, 255))

    # Ensure output directory exists and save
    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.exists(out_dir):
        os.makedirs(out_dir, exist_ok=True)
    
    img.save(output_path, "PNG")
    print(f"Hook card successfully created at: {output_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate retro hook card overlay")
    parser.add_argument("--text", required=True, help="Punchy hook text")
    parser.add_argument("--handle", default="", help="Clipping account handle (e.g. @zidan_clips)")
    parser.add_argument("--width", type=int, default=1080, help="Canvas width")
    parser.add_argument("--height", type=int, default=1920, help="Canvas height")
    parser.add_argument("--output", default="hook_card.png", help="Output PNG file path")

    args = parser.parse_args()
    generate_retro_hook_card(
        text=args.text,
        handle=args.handle,
        canvas_w=args.width,
        canvas_h=args.height,
        output_path=args.output
    )
