import os

import cloudinary
import cloudinary.uploader

cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
    api_key=os.getenv("CLOUDINARY_API_KEY"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET"),
    secure=True,
)


def upload_file(file_path: str, cloud_folder: str = "snapshots") -> str | None:
    if not os.path.isfile(file_path):
        print(f"[STORAGE] File not found: {file_path}")
        return None

    required = ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET")
    if not all(os.getenv(name) for name in required):
        print("[STORAGE] Cloudinary credentials are not configured; upload skipped.")
        return None

    resource_type = "video" if file_path.lower().endswith(".mp4") else "image"
    try:
        response = cloudinary.uploader.upload(
            file_path,
            folder=cloud_folder,
            resource_type=resource_type,
        )
        secure_url = response.get("secure_url")
        if secure_url and resource_type == "video":
            secure_url = secure_url.replace("/upload/", "/upload/f_auto/")
        return secure_url
    except Exception as error:
        print(f"[STORAGE] Upload failed: {error}")
        return None
