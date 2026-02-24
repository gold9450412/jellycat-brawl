import os
import glob
from PIL import Image

output_dir = "d:/jellcat/assets/"

def flood_fill_transparent(pattern, base_name, tolerance=30):
    files = glob.glob(pattern)
    if not files:
        print(f"Skipping {base_name}, no file found matching: {pattern}")
        return
    file_path = files[0]
    print(f"Processing {file_path} to {base_name}")
    
    img = Image.open(file_path).convert("RGBA")
    width, height = img.size
    pixels = img.load()
    
    # Target color is the top-left pixel
    target_color = pixels[0, 0]
    
    # Simple stack-based flood fill
    stack = [(0, 0), (width-1, 0), (0, height-1), (width-1, height-1)]
    visited = set()
    
    def color_match(c1, c2, tol):
        return abs(c1[0]-c2[0])<=tol and abs(c1[1]-c2[1])<=tol and abs(c1[2]-c2[2])<=tol

    while stack:
        x, y = stack.pop()
        if (x, y) in visited:
            continue
        visited.add((x, y))
        
        if color_match(pixels[x, y], target_color, tolerance):
            pixels[x, y] = (255, 255, 255, 0)
            if x > 0: stack.append((x-1, y))
            if x < width - 1: stack.append((x+1, y))
            if y > 0: stack.append((x, y-1))
            if y < height - 1: stack.append((x, y+1))

    img.save(os.path.join(output_dir, f"{base_name}.png"), "PNG")
    print(f"Saved {base_name}.png")

flood_fill_transparent("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_1_*.png", "fighter_1", tolerance=45)
flood_fill_transparent("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_2_*.png", "fighter_2", tolerance=45)
flood_fill_transparent("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_3_*.png", "fighter_3", tolerance=45)
flood_fill_transparent("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_4_*.png", "fighter_4", tolerance=45)
