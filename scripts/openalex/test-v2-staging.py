"""Exercise fail-closed archive handling without writing to public/ or dist/."""
import hashlib
import io
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
import unittest

stage=Path(__file__).with_name("stage-v2.py")
module=runpy.run_path(str(stage))
allowed="web/0/network.json"

class Gate(unittest.TestCase):
    def test_archive_guards(self):
        for names,kind,corrupt in [
            ([allowed],tarfile.REGTYPE,False),
            ([allowed],tarfile.REGTYPE,True),
            ([],tarfile.REGTYPE,False),
            ([allowed,allowed],tarfile.REGTYPE,False),
            (["web/../leak.json"],tarfile.REGTYPE,False),
            (["/web/0/network.json"],tarfile.REGTYPE,False),
            (["web/0/bfs_interim.json"],tarfile.REGTYPE,False),
            ([allowed],tarfile.SYMTYPE,False),
            ([allowed],tarfile.LNKTYPE,False),
        ]:
            with self.subTest(names=names,kind=kind,corrupt=corrupt), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                archive=root/"core.tgz"
                with tarfile.open(archive,"w:gz") as tar:
                    for name in names:
                        m=tarfile.TarInfo(name)
                        m.type=kind
                        if kind==tarfile.REGTYPE:
                            m.size=2
                        else:
                            m.linkname="../../leak.json"
                        tar.addfile(m,io.BytesIO(b"{}"))
                digest=[archive.stat().st_size,"bad" if corrupt else hashlib.sha256(archive.read_bytes()).hexdigest()]
                def do():
                    module["unpack"](archive,digest,{allowed},root/"target",{})
                if names==[allowed] and not corrupt and kind==tarfile.REGTYPE:
                    do()
                    self.assertEqual((root/"target/0/network.json").read_bytes(),b"{}")
                else:
                    self.assertRaises(ValueError,do)
                self.assertFalse((root/"leak.json").exists())

    def test_missing_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for flags in ([],["--non-bfs"]):
                result=subprocess.run([sys.executable,str(stage),tmp,str(root/"new"),*flags],capture_output=True)
                self.assertNotEqual(result.returncode,0)
                self.assertFalse((root/"new").exists())
    def test_inventory(self):
        expected=module["expected"]()
        self.assertEqual(len(expected["exact.tgz"]),4656)
        self.assertEqual(sum(len(v) for k,v in expected.items() if k!="exact.tgz"),16313)

if __name__=="__main__":
    unittest.main()
