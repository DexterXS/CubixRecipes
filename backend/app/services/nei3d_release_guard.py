"""Interprocess guard for release pointer mutations on a shared server volume."""
from contextlib import contextmanager
import os

@contextmanager
def release_write_guard(root):
    root.mkdir(parents=True,exist_ok=True)
    with (root/'.release.lock').open('a+b') as handle:
        if os.name=='nt':
            import msvcrt
            if handle.tell()==0:
                handle.write(b'\0');handle.flush()
            handle.seek(0)
            msvcrt.locking(handle.fileno(),msvcrt.LK_LOCK,1)
            try:yield
            finally:
                handle.seek(0)
                msvcrt.locking(handle.fileno(),msvcrt.LK_UNLCK,1)
        else:
            import fcntl
            fcntl.flock(handle.fileno(),fcntl.LOCK_EX)
            try:yield
            finally:fcntl.flock(handle.fileno(),fcntl.LOCK_UN)
