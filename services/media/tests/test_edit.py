import subprocess
from app.edit import edit, captions
from app.probe import probe


def test_retime():
    text = captions([dict(start=4, end=4.5, text="Hello")], [[0,1],[3,5]])
    assert "00:00:02,000 --> 00:00:02,500" in text


def test_cpu_cut(tmp_path):
    source = tmp_path / "raw video.mp4"
    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=s=320x240:r=24:d=4",
                    "-f","lavfi","-i","sine=duration=4","-af","volume=0:enable='between(t,1,3)'",
                    "-c:v","mpeg4","-c:a","aac",str(source)],check=True)
    out = tmp_path / "rough cut"
    plan = edit(source,out)
    assert len(plan["keep"]) == 2
    for name, orientation in [("portrait","vertical"),("landscape","horizontal")]:
        info = probe(out/(name+".mp4"))
        assert info["orientation"] == orientation and info["hasAudio"]
        assert 2 < info["durationSec"] < 2.6
    assert (out/"thumbnail.jpg").stat().st_size > 0


def test_cleanup_keeps_last_take():
    from app.edit import cleanup
    text = "Um This is a test. This is a test. End."
    words = [dict(start=i, end=i+1, text=w) for i,w in enumerate(text.split())]
    ranges, removed = cleanup(words, [[0,10]])
    assert ranges == [[5,10]]
    assert [r[2] for r in removed] == ["hesitation", "retake"]
