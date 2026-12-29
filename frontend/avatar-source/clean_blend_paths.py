"""Takes the folders of this computer out of .blend files. Run it before every commit of a .blend: the repository is public.

    blender -b --factory-startup --python-exit-code 1 --python frontend/avatar-source/clean_blend_paths.py -- [--check] file.blend [...]

--check only searches and changes nothing. Both ways list what they find, and fail when something is (still) there.

It works on the bytes of the saved file, because Blender itself cannot do it: a text lives in a box of fixed size, and a shorter
text that is written over a longer one leaves the end of the old one behind its terminator. In every file it looks for:
  1. leftovers: anything behind the terminator of a text box (the file describes its own structures, so all boxes are known);
  2. absolute paths: a text box that starts with a folder of the computer;
  3. traces: pieces of paths and of the names of this computer anywhere in the file, whatever they belong to.
All of it is replaced by zeros of the same length, so nothing else moves. Close the file in Blender before cleaning it.
build_penalty_scene.py cleans what it saves by itself; avatar.blend is saved by hand and must be cleaned by hand.
"""
import getpass
import os
import re
import struct
import sys
import tempfile

import numpy
import zstandard

ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
# How Blender compresses: frames of 1 MiB and, at the end, a table to jump to any of them.
FRAME_SIZE = 1 << 20
COMPRESSION_LEVEL = 3
SEEK_TABLE_MAGIC, SEEK_TABLE_FOOTER_MAGIC = 0x184D2A5E, 0x8F92EAB1
# Shorter arrays of characters are flags and paddings, not texts.
SMALLEST_TEXT_BOX = 24
# A piece of a name this long is recognized when its beginning was overwritten.
NAME_END_LENGTH = 6
READABLE = rb"[\x20-\x7e]"


def own_names():
    """The names that say whose computer this is: the user, and every folder above this file and above the temporary files."""
    folders = {name for path in (os.path.abspath(__file__), os.path.expanduser("~"), os.path.realpath(tempfile.gettempdir()), tempfile.gettempdir())
               for name in path.split(os.sep)[1:]}
    # folders of the repository, not of the computer
    return getpass.getuser(), {name for name in folders if len(name) >= NAME_END_LENGTH} - {"frontend", "avatar-source", os.path.basename(__file__)}


def trace_pattern():
    separator = rb"[/\\]"
    user, folders = own_names()
    traces = [
        rb"/(?:Users|home|root|private|tmp|Volumes|var/folders|var/tmp)/", rb"(?i:users|home)" + separator + rb"[\w.-]+" + separator,
        rb"[A-Za-z]:\\+[\w .-]{2,}\\", rb"\\Users\\", rb"AppData", rb"\.cache/", rb"\.config/", rb"Library/", rb"Desktop\b", rb"Documents/", rb"Downloads/",
        rb"(?:/|\bT/)tmp\w{6}", rb"\btmp[a-z0-9_]{8}" + separator, rb"\w{8}0000gn", rb"claude-\d+", rb"scratch(?:pad)", rb"-wt/",
        re.escape(user[-NAME_END_LENGTH:].encode()),
    ]
    for name in sorted(folders):
        traces.append(separator + re.escape(name.encode()) + rb"(?![\w-])")
        traces.append(re.escape(name[-NAME_END_LENGTH:].encode()) + separator)
    return re.compile(rb"|".join(rb"(?:" + trace + rb")" for trace in traces))


def read_blend(path):
    with open(path, "rb") as file:
        content = file.read()
    is_compressed = content.startswith(ZSTD_MAGIC)
    if is_compressed:
        with zstandard.ZstdDecompressor().stream_reader(content, read_across_frames=True) as reader:
            content = reader.read()
    if not content.startswith(b"BLENDER"):
        raise RuntimeError(f"{path} is not a .blend")
    return bytearray(content), is_compressed


def compress(content):
    compressor = zstandard.ZstdCompressor(level=COMPRESSION_LEVEL, write_checksum=False)
    compressed, sizes = bytearray(), []
    for start in range(0, len(content), FRAME_SIZE):
        part = bytes(content[start:start + FRAME_SIZE])
        frame = compressor.compress(part)
        compressed += frame
        sizes.append((len(frame), len(part)))
    table = b"".join(struct.pack("<II", *size) for size in sizes) + struct.pack("<IBI", len(sizes), 0, SEEK_TABLE_FOOTER_MAGIC)
    return bytes(compressed) + struct.pack("<II", SEEK_TABLE_MAGIC, len(table)) + table


def read_blocks(content):
    """(code, number of the structure, start of the data, length, count) of every block."""
    if content[7:9] != b"17" or content[12:13] != b"v":
        raise RuntimeError("Unknown .blend header: save the file with Blender 5 or newer.")
    position, blocks = 17, []
    while True:
        code, structure, _, length, count = struct.unpack_from("<4siQqq", content, position)
        position += 32
        blocks.append((code.rstrip(b"\0"), structure, position, length, count))
        position += length
        if code == b"ENDB":
            return blocks


class Structures:
    """The description of all structures, which Blender saves in the block DNA1."""

    def __init__(self, content, start):
        self.content, self.start, self.position = content, start, start + 4
        self.names = self.read_texts(b"NAME")
        self.types = self.read_texts(b"TYPE")
        self.read_tag(b"TLEN")
        self.sizes = self.read_numbers("H", len(self.types))
        self.read_tag(b"STRC")
        self.structures = []
        for _ in range(self.read_numbers("I", 1)[0]):
            type_index, field_count = self.read_numbers("H", 2)
            fields = self.read_numbers("H", 2 * field_count)
            self.structures.append((type_index, list(zip(fields[::2], fields[1::2]))))
        self.structure_of_type = {type_index: fields for type_index, fields in self.structures}
        self.boxes_of_type = {}

    def read_tag(self, tag):
        self.position = self.start + (self.position - self.start + 3) // 4 * 4
        assert self.content[self.position:self.position + 4] == tag, f"damaged DNA: {tag} expected"
        self.position += 4

    def read_numbers(self, letter, count):
        numbers = struct.unpack_from(f"<{count}{letter}", self.content, self.position)
        self.position += struct.calcsize(f"<{count}{letter}")
        return numbers

    def read_texts(self, tag):
        self.read_tag(tag)
        texts = []
        for _ in range(self.read_numbers("I", 1)[0]):
            end = self.content.index(0, self.position)
            texts.append(self.content[self.position:end].decode())
            self.position = end + 1
        return texts

    def text_boxes(self, type_index):
        """(offset, size, name) of every text box in a structure, also the ones in the structures inside of it."""
        if type_index in self.boxes_of_type:
            return self.boxes_of_type[type_index]
        boxes, offset = [], 0
        for field_type, name_index in self.structure_of_type[type_index]:
            name = self.names[name_index]
            lengths = [int(length) for length in re.findall(r"\[(\d+)\]", name)]
            count = int(numpy.prod(lengths)) if lengths else 1
            is_pointer = name.startswith(("*", "(*"))
            size = 8 if is_pointer else self.sizes[field_type]
            if not is_pointer and self.types[field_type] == "char" and lengths and lengths[-1] >= SMALLEST_TEXT_BOX:
                boxes += [(offset + index, lengths[-1], f"{self.types[type_index]}.{name}") for index in range(0, count, lengths[-1])]
            elif not is_pointer and field_type in self.structure_of_type:
                inner_boxes = self.text_boxes(field_type)
                boxes += [(offset + index * size + inner_offset, inner_size, name) for index in range(count) for inner_offset, inner_size, name in inner_boxes]
            offset += size * count
        assert offset == self.sizes[type_index], f"damaged DNA: size of {self.types[type_index]}"
        self.boxes_of_type[type_index] = boxes
        return boxes


def text_boxes_of(content):
    blocks = read_blocks(content)
    structures = Structures(content, next(start for code, _, start, _, _ in blocks if code == b"DNA1"))
    for code, structure, start, length, count in blocks:
        if structure <= 0 and code in (b"DATA", b"DNA1", b"TEST", b"REND", b"ENDB"):  # numbers and pictures without a structure
            continue
        type_index = structures.structures[structure][0]
        size = structures.sizes[type_index]
        if length < size * count:
            continue
        for index in range(count):
            for offset, box_size, name in structures.text_boxes(type_index):
                yield start + index * size + offset, box_size, name


def find_leaks(content, pattern):
    """(kind, start, end, description) of everything that must not be published."""
    leaks = []
    for start, size, name in text_boxes_of(content):
        box = content[start:start + size]
        end = box.find(0)
        text = bytes(box if end < 0 else box[:end])
        if re.match(rb"/(?!/)|[A-Za-z]:[/\\]|\\\\", text):
            leaks.append(("absolute path", start, start + size, name))
        elif end >= 0 and any(box[end:]):
            leaks.append(("leftover", start + end, start + size, name))
    for match in pattern.finditer(content):
        start, end = match.span()
        while start and re.match(READABLE, content[start - 1:start]):
            start -= 1
        end = re.compile(READABLE + b"*").match(content, end).end()
        leaks.append(("trace", start, end, "anywhere"))
    return leaks


def print_leaks(file_name, content, leaks):
    counts = {kind: sum(leak[0] == kind for leak in leaks) for kind in ("absolute path", "leftover", "trace")}
    print(f"{file_name}: {counts['absolute path']} absolute paths, {counts['leftover']} leftovers, {counts['trace']} traces")
    shown = set()
    for kind, start, end, name in leaks:
        texts = b" | ".join(re.findall(READABLE + rb"{4,}", bytes(content[start:end])))[:200]
        if texts and (kind, name, texts) not in shown:
            shown.add((kind, name, texts))
            print(f"    {kind} in {name} at {start}: {texts.decode('latin-1')}")


def clean_blend_file(path, only_check=False):
    """True when the file is clean in the end."""
    file_name, pattern = os.path.basename(path), trace_pattern()
    content, is_compressed = read_blend(path)
    leaks = find_leaks(content, pattern)
    print_leaks(file_name, content, leaks)
    if only_check:
        return not leaks
    while leaks:  # never shorter or longer: only zeros in the same places
        for _, start, end, _ in leaks:
            content[start:end] = bytes(end - start)
        leaks = find_leaks(content, pattern)
    temporary_path = f"{path}.cleaning"
    with open(temporary_path, "wb") as file:
        file.write(compress(content) if is_compressed else content)
    os.replace(temporary_path, path)
    saved_content, _ = read_blend(path)
    left_leaks = find_leaks(saved_content, pattern)
    is_clean = saved_content == content and not left_leaks
    print(f"{file_name}: {'clean' if is_clean else 'NOT CLEAN'}, {len(left_leaks)} left, {os.path.getsize(path)} bytes")
    return is_clean


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    blend_paths = [argument for argument in arguments if argument != "--check"]
    if not blend_paths:
        raise SystemExit("Give the .blend files after --")
    results = [clean_blend_file(blend_path, only_check="--check" in arguments) for blend_path in blend_paths]
    if not all(results):
        sys.exit(1)
