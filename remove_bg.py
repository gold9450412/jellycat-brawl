import os
import glob
from rembg import remove
from PIL import Image

output_dir = "d:/jellcat/assets/"

def process_file(pattern, base_name):
    files = glob.glob(pattern)
    if not files:
        print(f"Skipping {base_name}, no file found matching: {pattern}")
        return
    file_path = files[0]
    print(f"Processing {file_path} to {base_name}")
    input_image = Image.open(file_path)
    output_image = remove(input_image)
    output_path = os.path.join(output_dir, f"{base_name}.png")
    output_image.save(output_path)
    print(f"Saved {output_path}")

process_file("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_1_*.png", "fighter_1")
process_file("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_2_*.png", "fighter_2")
process_file("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_3_*.png", "fighter_3")
process_file("C:/Users/11405063/.gemini/antigravity/brain/07a6847d-b55d-4293-9ef6-33b67ed92df6/jellycat_fighter_4_*.png", "fighter_4")
