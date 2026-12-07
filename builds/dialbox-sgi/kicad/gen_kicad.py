#!/usr/bin/env python3
"""Generate dialbox.kicad_sch — KiCad 7 schematic for the SGI Dial Box.

Source of truth: ../../hardware/BOM.csv and hardware/gen_schematic.py in the
SGIDialBoXX repo (pin map, DE-9 DCE wiring, WS2812B chain, PEC11R filters).

The schematic is label-based: every pin ends in a short wire plus a net label
(or a power symbol), so the netlist is readable and unambiguous without long
wires crossing the sheet.

Run:  python3 gen_kicad.py     ->  dialbox.kicad_sch
"""
import uuid

SHEET_UUID = "d1a1b0c0-0000-4000-8000-00000000b001"
PROJECT = "dialbox"
OUT = "dialbox.kicad_sch"

_wire_uuid = [0]
_pwr = [0]


def uid():
    return str(uuid.uuid4())


def fmt(v):
    if isinstance(v, int):
        return str(v)
    s = f"{v:.4f}".rstrip("0").rstrip(".")
    return s if s else "0"


# ----------------------------------------------------------------- symbols
class Lib:
    def __init__(self, name, ref, value, w, h, pins, graphics="", power=False,
                 pin_len=2.54, ref_dx=None, ref_dy=None):
        self.name, self.ref, self.value = name, ref, value
        self.w, self.h, self.pins, self.graphics = w, h, pins, graphics
        self.power, self.pin_len = power, pin_len
        self.ref_dx = -w / 2 if ref_dx is None else ref_dx
        self.ref_dy = h / 2 + 2.54 if ref_dy is None else ref_dy

    def sexp(self):
        base = self.name.split(":")[-1]
        pins = []
        for p in self.pins:
            num, pname, x, y, ang = p[:5]
            etype = p[5] if len(p) > 5 else "passive"
            pins.append(
                f'        (pin {etype} line (at {fmt(x)} {fmt(y)} {ang}) (length {fmt(self.pin_len)})\n'
                f'          (name "{pname}" (effects (font (size 1.016 1.016))))\n'
                f'          (number "{num}" (effects (font (size 1.016 1.016)))))')
        ref_hide = " hide" if self.power else ""
        return (
            f'    (symbol "{self.name}"{ " (power)" if self.power else ""}'
            f' (pin_names (offset 1.016)) (in_bom yes) (on_board yes)\n'
            f'      (property "Reference" "{self.ref}" (at {fmt(self.ref_dx)} {fmt(self.ref_dy)} 0)\n'
            f'        (effects (font (size 1.27 1.27)) (justify left){ref_hide}))\n'
            f'      (property "Value" "{self.value}" (at {fmt(self.ref_dx)} {fmt(-self.h/2 - 2.54)} 0)\n'
            f'        (effects (font (size 1.27 1.27)) (justify left)))\n'
            f'      (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))\n'
            f'      (property "Datasheet" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))\n'
            f'      (symbol "{base}_0_1"\n'
            f'        (rectangle (start {fmt(-self.w/2)} {fmt(-self.h/2)}) (end {fmt(self.w/2)} {fmt(self.h/2)})\n'
            f'          (stroke (width 0.254) (type default)) (fill (type background)))\n'
            f'{self.graphics}'
            f'      )\n'
            f'      (symbol "{base}_1_1"\n' + "\n".join(pins) + "\n      )\n"
            f'    )')


def block(name, pins_spec, h=None, w=46, ref=None, value=None):
    """Rectangle block: pins_spec = [(side, num, name, offset_y), ...]"""
    pins = []
    ys = [p[3] for p in pins_spec]
    if h is None:
        h = max(20, (max(ys) - min(ys)) + 15)
    for side, num, pname, y in pins_spec:
        if side == "L":
            pins.append((num, pname, -w / 2 - 2.54, y, 0))
        else:
            pins.append((num, pname, w / 2 + 2.54, y, 180))
    return Lib(name, ref or "U", value or name.split(":")[-1], w, h, pins,
               ref_dx=-w / 2, ref_dy=h / 2 + 3)


LIB_R = Lib("dialbox:R", "R", "R", 7.62, 3.81, [
    ("1", "~", -3.81, 0, 0), ("2", "~", 3.81, 0, 180)], pin_len=1.27,
    graphics="        (rectangle (start -2.54 -1.016) (end 2.54 1.016)"
             " (stroke (width 0.2032) (type default)) (fill (type none)))\n")
LIB_C = Lib("dialbox:C", "C", "C", 6.35, 3.81, [
    ("1", "~", -3.81, 0, 0), ("2", "~", 3.81, 0, 180)], pin_len=1.905,
    graphics="        (polyline (pts (xy -1.27 -1.905) (xy -1.27 1.905))"
             " (stroke (width 0.3048) (type default)) (fill (type none)))\n"
             "        (polyline (pts (xy 1.27 -1.905) (xy 1.27 1.905))"
             " (stroke (width 0.3048) (type default)) (fill (type none)))\n")

LIB_ENC = block("dialbox:PEC11R", [
    ("L", "3", "C", 6), ("L", "4", "SW1", 0),
    ("R", "1", "A", 6), ("R", "2", "B", 0), ("R", "5", "SW2", -6)],
    w=24, h=26, ref="ENC", value="PEC11R-4215F")

PINS_ES = [(32, 33), (25, 26), (27, 14), (13, 4),
           (18, 19), (34, 35), (36, 39), (23, 15)]
es_pins = []
y = 40
for a, b in PINS_ES:
    es_pins.append(("L", f"IO{a}", f"IO{a}", y)); y -= 5
    es_pins.append(("L", f"IO{b}", f"IO{b}", y)); y -= 5
for num, name, yy in (("3V3", "3V3", 40), ("5V", "5V", 30), ("GND", "GND", 20),
                      ("IO21", "IO21", 10), ("IO22", "IO22", 0), ("IO17", "IO17", -10),
                      ("IO16", "IO16", -20), ("IO2", "IO2", -30), ("IO12", "IO12", -40)):
    es_pins.append(("R", num, name, yy))
LIB_ES = block("dialbox:ESP32-DevKitC", es_pins, w=50, h=94, ref="U", value="ESP32-DevKitC v4")

LIB_PCF = block("dialbox:PCF8574", [
    ("L", "4", "P0", 20), ("L", "5", "P1", 15), ("L", "6", "P2", 10), ("L", "7", "P3", 5),
    ("L", "9", "P4", 0), ("L", "10", "P5", -5), ("L", "11", "P6", -10), ("L", "12", "P7", -15),
    ("R", "1", "A0", 25), ("R", "2", "A1", 20), ("R", "3", "A2", 15), ("R", "16", "VDD", 10),
    ("R", "15", "SDA", 5), ("R", "14", "SCL", 0), ("R", "13", "INT", -5), ("R", "8", "GND", -10)],
    w=44, h=64, ref="U", value="PCF8574")

LIB_MAX = block("dialbox:MAX3232", [
    ("L", "11", "T1IN", 25), ("L", "10", "T2IN", 15), ("L", "1", "C1+", 5),
    ("L", "3", "C1-", 0), ("L", "4", "C2+", -5), ("L", "5", "C2-", -10),
    ("R", "14", "T1OUT", 25), ("R", "7", "T2OUT", 15), ("R", "2", "V+", 5),
    ("R", "6", "V-", 0), ("R", "16", "VCC", -5), ("R", "15", "GND", -10)],
    w=44, h=64, ref="U", value="MAX3232CPE")

LIB_BUF = block("dialbox:74AHCT125", [
    ("L", "1", "1OE", 10), ("L", "2", "1A", 5),
    ("R", "3", "1Y", 5), ("R", "14", "VCC", 0), ("R", "7", "GND", -5)],
    w=40, h=30, ref="U", value="74AHCT125")

LIB_DE9 = block("dialbox:DE9-F", [
    ("L", "1", "NC", 32), ("L", "2", "RD", 24), ("L", "3", "TD", 16),
    ("L", "4", "RTS", 8), ("L", "5", "CTS", 0), ("L", "6", "NC", -8),
    ("L", "7", "SG", -16), ("L", "8", "DCD", -24), ("L", "9", "DTR", -32)],
    w=34, h=74, ref="J", value="DE-9 female")

LIB_LED = block("dialbox:WS2812B", [
    ("L", "4", "DIN", 4), ("R", "2", "DOUT", 4),
    ("R", "1", "VDD", -4), ("R", "3", "GND", -9)],
    w=22, h=26, ref="D", value="WS2812B")

LIB_GND = Lib("power:GND", "#PWR", "GND", 0, 0, [("1", "GND", 0, 0, 90, "power_in")],
              power=True, pin_len=0,
              graphics="        (polyline (pts (xy -1.27 1.27) (xy 1.27 1.27))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n"
                       "        (polyline (pts (xy -0.762 2.032) (xy 0.762 2.032))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n"
                       "        (polyline (pts (xy -0.254 2.794) (xy 0.254 2.794))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n"
                       "        (polyline (pts (xy 0 0) (xy 0 1.27))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n")
LIB_3V3 = Lib("power:+3V3", "#PWR", "+3V3", 0, 0, [("1", "+3V3", 0, 0, 270, "power_in")],
              power=True, pin_len=0,
              graphics="        (polyline (pts (xy 0 0) (xy 0 -1.27))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n"
                       "        (polyline (pts (xy -0.762 -1.27) (xy 0.762 -1.27) (xy 0 -2.54) (xy -0.762 -1.27))"
                       " (stroke (width 0.254) (type default)) (fill (type none)))\n")
LIB_5V = Lib("power:+5V", "#PWR", "+5V", 0, 0, [("1", "+5V", 0, 0, 270, "power_in")],
             power=True, pin_len=0,
             graphics="        (polyline (pts (xy 0 0) (xy 0 -1.27))"
                      " (stroke (width 0.254) (type default)) (fill (type none)))\n"
                      "        (polyline (pts (xy -0.762 -1.27) (xy 0.762 -1.27) (xy 0 -2.54) (xy -0.762 -1.27))"
                      " (stroke (width 0.254) (type default)) (fill (type none)))\n")

LIBS = [LIB_R, LIB_C, LIB_ENC, LIB_ES, LIB_PCF, LIB_MAX, LIB_BUF, LIB_DE9, LIB_LED,
        LIB_GND, LIB_3V3, LIB_5V]

# ----------------------------------------------------------------- canvas
items = []


def add(s):
    items.append(s)


def wire(x1, y1, x2, y2):
    _wire_uuid[0] += 1
    add(f'  (wire (pts (xy {fmt(x1)} {fmt(y1)}) (xy {fmt(x2)} {fmt(y2)}))\n'
        f'    (stroke (width 0) (type default)) (uuid {uid()}))')


def label(name, x, y, rot=0, side="right"):
    just = "left" if side == "right" else "right"
    add(f'  (label "{name}" (at {fmt(x)} {fmt(y)} {rot})\n'
        f'    (effects (font (size 1.27 1.27)) (justify {just} bottom))\n'
        f'    (uuid {uid()}))')


def power(lib, x, y):
    _pwr[0] += 1
    ref = f"#PWR{_pwr[0]:03d}"
    add(f'  (symbol (lib_id "{lib.name}") (at {fmt(x)} {fmt(y)} 0) (unit 1)\n'
        f'    (in_bom yes) (on_board yes)\n'
        f'    (uuid {uid()})\n'
        f'    (property "Reference" "{ref}" (at {fmt(x)} {fmt(y + 5)} 0)\n'
        f'      (effects (font (size 1.27 1.27)) hide))\n'
        f'    (property "Value" "{lib.value}" (at {fmt(x)} {fmt(y + 4)} 0)\n'
        f'      (effects (font (size 1.016 1.016))))\n'
        f'    (property "Footprint" "" (at {fmt(x)} {fmt(y)} 0) (effects (font (size 1.27 1.27)) hide))\n'
        f'    (property "Datasheet" "" (at {fmt(x)} {fmt(y)} 0) (effects (font (size 1.27 1.27)) hide))\n'
        f'    (pin "1" (uuid {uid()}))\n'
        f'    (instances (project "{PROJECT}" (path "/{SHEET_UUID}" (reference "{ref}") (unit 1))))\n'
        f'  )')


def place(lib, ref, value, x, y, rot=0, hide_value=False, value_override=None):
    props = []
    rx, ry = x - lib.w / 2, y - lib.h / 2 - 2.54
    props.append(f'    (property "Reference" "{ref}" (at {fmt(rx)} {fmt(ry)} 0)\n'
                 f'      (effects (font (size 1.27 1.27)) (justify left)))')
    vv = value_override if value_override is not None else value
    vx, vy = x - lib.w / 2, y + lib.h / 2 + 2.54
    props.append(f'    (property "Value" "{vv}" (at {fmt(vx)} {fmt(vy)} 0)\n'
                 f'      (effects (font (size 1.27 1.27)) (justify left){" hide" if hide_value else ""}))')
    props.append(f'    (property "Footprint" "" (at {fmt(x)} {fmt(y)} 0) (effects (font (size 1.27 1.27)) hide))')
    props.append(f'    (property "Datasheet" "" (at {fmt(x)} {fmt(y)} 0) (effects (font (size 1.27 1.27)) hide))')
    pins = "\n".join(f'    (pin "{p[0]}" (uuid {uid()}))' for p in lib.pins)
    add(f'  (symbol (lib_id "{lib.name}") (at {fmt(x)} {fmt(y)} {rot}) (unit 1)\n'
        f'    (in_bom yes) (on_board yes)\n'
        f'    (uuid {uid()})\n' + "\n".join(props) + "\n" + pins + "\n"
        f'    (instances (project "{PROJECT}" (path "/{SHEET_UUID}" (reference "{ref}") (unit 1))))\n'
        f'  )')


def pin_pos(lib, x, y, num):
    """Connection point of a pin for a symbol placed at (x, y) without rotation."""
    for p in lib.pins:
        if str(p[0]) == str(num):
            return x + p[2], y + p[3]
    raise KeyError(f"{lib.name} pin {num}")


def stub_label(lib, x, y, num, net, length=7.62, side="auto"):
    px, py = pin_pos(lib, x, y, num)
    dx = -length if px < x else length
    if side == "left":
        dx = -abs(dx)
    elif side == "right":
        dx = abs(dx)
    wire(px, py, px + dx, py)
    label(net, px + dx, py, 0, "right" if dx > 0 else "left")
    return px + dx, py


def stub_power(lib, x, y, num, pw, length=6.35):
    px, py = pin_pos(lib, x, y, num)
    dx = -length if px < x else length
    wire(px, py, px + dx, py)
    power(pw, px + dx, py)


def two_terminal(lib, ref, value, x, y, left_net, right_net, left_power=None, right_power=None):
    """Horizontal R/C: net label or power symbol on each side."""
    place(lib, ref, value, x, y)
    p1 = (x - 3.81, y)
    p2 = (x + 3.81, y)
    wire(p1[0], p1[1], p1[0] - 5.08, p1[1])
    if left_power:
        power(left_power, p1[0] - 5.08, p1[1])
    else:
        label(left_net, p1[0] - 5.08, p1[1], 0, "left")
    wire(p2[0], p2[1], p2[0] + 5.08, p2[1])
    if right_power:
        power(right_power, p2[0] + 5.08, p2[1])
    else:
        label(right_net, p2[0] + 5.08, p2[1], 0, "right")


# ----------------------------------------------------------------- sheet
def sheet():
    # ---- 8 encoder channels (4 x 2) ------------------------------------
    for i in range(8):
        col, row = i % 4, i // 4
        cx = 40 + col * 150
        cy = 90 + row * 510
        place(LIB_ENC, f"ENC{i+1}", "PEC11R-4215F", cx, cy)
        stub_power(LIB_ENC, cx, cy, "3", LIB_GND)
        stub_power(LIB_ENC, cx, cy, "4", LIB_GND)
        stub_label(LIB_ENC, cx, cy, "1", f"ENC{i+1}_A")
        stub_label(LIB_ENC, cx, cy, "2", f"ENC{i+1}_B")
        stub_label(LIB_ENC, cx, cy, "5", f"BTN{i+1}")

        # pull-ups: A, B, SW2 -> 10k -> +3V3  (R1..R24)
        two_terminal(LIB_R, f"R{3*i+1}", "10k", cx + 26, cy + 6,
                     None, f"ENC{i+1}_A", left_power=LIB_3V3)
        two_terminal(LIB_R, f"R{3*i+2}", "10k", cx + 26, cy,
                     None, f"ENC{i+1}_B", left_power=LIB_3V3)
        two_terminal(LIB_R, f"R{3*i+3}", "10k", cx + 26, cy - 6,
                     None, f"BTN{i+1}", left_power=LIB_3V3)
        # A/B filters: 100 nF to GND (C1..C16)
        two_terminal(LIB_C, f"C{2*i+1}", "100n", cx + 26, cy - 16,
                     f"ENC{i+1}_A", None, right_power=LIB_GND)
        two_terminal(LIB_C, f"C{2*i+2}", "100n", cx + 26, cy - 22,
                     f"ENC{i+1}_B", None, right_power=LIB_GND)

    # ---- ESP32 ----------------------------------------------------------
    ex, ey = 700, 220
    place(LIB_ES, "U1", "ESP32-DevKitC v4", ex, ey)
    for idx, (a, b) in enumerate(PINS_ES):
        stub_label(LIB_ES, ex, ey, f"IO{a}", f"ENC{idx+1}_A")
        stub_label(LIB_ES, ex, ey, f"IO{b}", f"ENC{idx+1}_B")
    stub_power(LIB_ES, ex, ey, "3V3", LIB_3V3)
    stub_power(LIB_ES, ex, ey, "5V", LIB_5V)
    stub_power(LIB_ES, ex, ey, "GND", LIB_GND)
    stub_label(LIB_ES, ex, ey, "IO21", "SDA")
    stub_label(LIB_ES, ex, ey, "IO22", "SCL")
    stub_label(LIB_ES, ex, ey, "IO17", "SGI_TX")
    stub_label(LIB_ES, ex, ey, "IO16", "SGI_RX")
    stub_label(LIB_ES, ex, ey, "IO2", "STAT_LED")
    stub_label(LIB_ES, ex, ey, "IO12", "LED_DATA")

    # ---- PCF8574 --------------------------------------------------------
    px_, py_ = 900, 200
    place(LIB_PCF, "U3", "PCF8574", px_, py_)
    for k, num in enumerate(["4", "5", "6", "7", "9", "10", "11", "12"]):
        stub_label(LIB_PCF, px_, py_, num, f"BTN{k+1}")
    for num in ("1", "2", "3"):
        stub_power(LIB_PCF, px_, py_, num, LIB_GND)
    stub_power(LIB_PCF, px_, py_, "16", LIB_3V3)
    stub_label(LIB_PCF, px_, py_, "15", "SDA")
    stub_label(LIB_PCF, px_, py_, "14", "SCL")

    # I2C pull-ups (R25, R26)
    two_terminal(LIB_R, "R25", "4.7k", 1000, 380, None, "SDA", left_power=LIB_3V3)
    two_terminal(LIB_R, "R26", "4.7k", 1000, 390, None, "SCL", left_power=LIB_3V3)
    # 3V3 bulk (C22) and decoupling (C21)
    two_terminal(LIB_C, "C21", "100n", 1000, 410, None, None,
                 left_power=LIB_3V3, right_power=LIB_GND)
    two_terminal(LIB_C, "C22", "10u", 1000, 420, None, None,
                 left_power=LIB_3V3, right_power=LIB_GND)

    # ---- MAX3232 + DE-9 -------------------------------------------------
    mx, my = 900, 540
    place(LIB_MAX, "U2", "MAX3232CPE", mx, my)
    stub_label(LIB_MAX, mx, my, "11", "SGI_TX")
    stub_label(LIB_MAX, mx, my, "10", "RS_RD")
    stub_label(LIB_MAX, mx, my, "1", "C1P")
    stub_label(LIB_MAX, mx, my, "3", "C1N")
    stub_label(LIB_MAX, mx, my, "4", "C2P")
    stub_label(LIB_MAX, mx, my, "5", "C2N")
    stub_label(LIB_MAX, mx, my, "14", "T1OUT")
    stub_label(LIB_MAX, mx, my, "7", "SGI_RX")
    stub_label(LIB_MAX, mx, my, "2", "VP")
    stub_label(LIB_MAX, mx, my, "6", "VN")
    stub_power(LIB_MAX, mx, my, "16", LIB_3V3)
    stub_power(LIB_MAX, mx, my, "15", LIB_GND)

    # charge pump caps C17..C20
    two_terminal(LIB_C, "C17", "100n", 800, 500, "C1P", "C1N")
    two_terminal(LIB_C, "C18", "100n", 800, 510, "C2P", "C2N")
    two_terminal(LIB_C, "C19", "100n", 800, 520, "VP", None, right_power=LIB_GND)
    two_terminal(LIB_C, "C20", "100n", 800, 530, "VN", None, right_power=LIB_GND)
    # T1OUT -> R27 100R -> RS_TD
    two_terminal(LIB_R, "R27", "100", 1000, 500, "T1OUT", "RS_TD")

    dx, dy = 1090, 510
    place(LIB_DE9, "J1", "DE-9 female (DCE)", dx, dy)
    stub_label(LIB_DE9, dx, dy, "2", "RS_RD")
    stub_label(LIB_DE9, dx, dy, "3", "RS_TD")
    stub_label(LIB_DE9, dx, dy, "5", "CTS")
    stub_power(LIB_DE9, dx, dy, "7", LIB_GND)
    stub_label(LIB_DE9, dx, dy, "8", "DCD")
    two_terminal(LIB_R, "R28", "1k", 1000, 550, "CTS", None, right_power=LIB_3V3)
    two_terminal(LIB_R, "R29", "1k", 1000, 560, "DCD", None, right_power=LIB_3V3)

    # ---- LED chain ------------------------------------------------------
    ux, uy = 700, 430
    place(LIB_BUF, "U4", "74AHCT125", ux, uy)
    stub_power(LIB_BUF, ux, uy, "1", LIB_GND)
    stub_label(LIB_BUF, ux, uy, "2", "LED_DATA")
    stub_label(LIB_BUF, ux, uy, "3", "LED_1", length=16)
    stub_power(LIB_BUF, ux, uy, "14", LIB_5V)
    stub_power(LIB_BUF, ux, uy, "7", LIB_GND)
    two_terminal(LIB_R, "R30", "330", 800, 430, "LED_1", "LED_D1")

    for k in range(8):
        lx = 700 + k * 46
        ly = 660
        place(LIB_LED, f"D{k+1}", "WS2812B", lx, ly)
        stub_power(LIB_LED, lx, ly, "1", LIB_5V)
        stub_power(LIB_LED, lx, ly, "3", LIB_GND)
        stub_label(LIB_LED, lx, ly, "4", f"LED_D{k+1}")
        if k < 7:
            stub_label(LIB_LED, lx, ly, "2", f"LED_D{k+2}")
    # C23 bulk on 5 V
    two_terminal(LIB_C, "C23", "470u", 1090, 660, None, None,
                 left_power=LIB_5V, right_power=LIB_GND)

    # ---- notes ----------------------------------------------------------
    add('  (text "SGI Dial Box — 8x PEC11R -> RS-232 (DCE).\\n'
        'All nets are joined by name; power via +3V3 / +5V / GND symbols."\n'
        '    (at 40 40 0) (effects (font (size 3.5 3.5)) (justify left bottom)) (uuid %s))' % uid())


def main():
    sheet()
    out = [
        "(kicad_sch (version 20230121) (generator eeschema)",
        f"  (uuid {SHEET_UUID})",
        '  (paper "A0")',
        "  (title_block",
        '    (title "SGI Dial Box Emulator — 8x PEC11R to RS-232 (DCE)")',
        '    (date "2026-12-07")',
        '    (rev "D")',
        '    (company "Creativity Labs")',
        '    (comment 1 "Generated by gen_kicad.py — do not edit by hand")',
        "  )",
        "  (lib_symbols",
        "\n".join(l.sexp() for l in LIBS),
        "  )",
        "\n".join(items),
        "  (sheet_instances (path \"/\" (page \"1\")))",
        ")",
        "",
    ]
    with open(OUT, "w") as f:
        f.write("\n".join(out))
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
