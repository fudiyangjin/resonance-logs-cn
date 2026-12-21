import os
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import URLError

from PIL import Image

import update_partner_avatars as avatars


class DownloadAvatarTests(unittest.TestCase):
    @patch.object(avatars, "urlopen")
    def test_numeric_username_uses_profile_avatar_url(self, urlopen):
        urlopen.side_effect = [
            BytesIO(b'{"avatar_url":"https://avatars.githubusercontent.com/u/42?v=4"}'),
            BytesIO(b"avatar"),
        ]

        self.assertEqual(avatars.download_avatar("18870"), b"avatar")
        profile, image = urlopen.call_args_list
        self.assertEqual(profile.args[0].full_url, "https://api.github.com/users/18870")
        self.assertEqual(image.args[0], "https://avatars.githubusercontent.com/u/42?v=4&s=128")


@patch.object(avatars, "download_avatar")
class RefreshAvatarsTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.output = Path(directory.name)
        buffer = BytesIO()
        Image.new("RGBA", (16, 16), (20, 90, 160, 128)).save(buffer, "PNG")
        self.png = buffer.getvalue()

    def test_converts_to_webp_and_skips_unchanged_files(self, download):
        download.return_value = self.png
        self.assertEqual(avatars.refresh_avatars(["TestUser"], self.output), 0)
        path = self.output / "TestUser.webp"
        with Image.open(path) as image:
            self.assertEqual(image.format, "WEBP")
            self.assertEqual(image.size, (128, 128))
            self.assertEqual(image.getchannel("A").getpixel((64, 64)), 128)

        # Backdate the file so even a fast rewrite changes its timestamp.
        os.utime(path, (1_600_000_000, 1_600_000_000))
        modified = path.stat().st_mtime_ns
        self.assertEqual(avatars.refresh_avatars(["TestUser"], self.output), 0)
        self.assertEqual(download.call_count, 2)
        self.assertEqual(path.stat().st_mtime_ns, modified)

    def test_failures_preserve_existing_files_and_continue(self, download):
        download.side_effect = [URLError("offline"), b"not an image", self.png]
        for name in ("alice", "bob"):
            (self.output / f"{name}.webp").write_bytes(b"original")

        failures = avatars.refresh_avatars(["alice", "bob", "carol"], self.output)

        self.assertEqual(failures, 2)
        for name in ("alice", "bob"):
            self.assertEqual((self.output / f"{name}.webp").read_bytes(), b"original")
        self.assertTrue((self.output / "carol.webp").is_file())

    def test_dry_run_neither_replaces_nor_creates_files(self, download):
        download.return_value = self.png
        old = self.output / "alice.webp"
        old.write_bytes(b"original")

        failures = avatars.refresh_avatars(["alice", "bob"], self.output, dry_run=True)

        self.assertEqual(failures, 0)
        self.assertEqual(download.call_count, 2)
        self.assertEqual(old.read_bytes(), b"original")
        self.assertEqual(list(self.output.iterdir()), [old])


if __name__ == "__main__":
    unittest.main()
