// Draws the Spanish text cards: white Times bold on black, like the English ones.
//
//   swift tools/cards.swift [folder]
//
// Without a folder it writes to text/es/pictures. Cards that only show a time have no entry here,
// the game takes the English picture for those. Needs macOS (Core Text and its Times New Roman).

import CoreGraphics
import CoreText
import Foundation
import ImageIO

let FONT = "TimesNewRomanPS-BoldMT"
let WIDTH = 640, HEIGHT = 480
let WIDEST: CGFloat = 590 // a longer row is squeezed into this
let SIZE: CGFloat = 44, SQUEEZE: CGFloat = 0.86 // of the plain rows

enum Edge { case left, centre, right }

/// One row of text. `base` is its baseline, counted from the top. `width` stretches or squeezes it to exactly that.
struct Row {
  var text: String
  var edge = Edge.centre
  var x: CGFloat = 320
  var base: CGFloat
  var size = SIZE
  var squeeze = SQUEEZE
  var width: CGFloat? = nil
}

struct Card {
  var number: Int
  var rows: [Row]
  var ground: CGFloat = 1 // how opaque the black is
}

/// One row in the middle of the screen.
func one(_ number: Int, _ text: String) -> Card { Card(number: number, rows: [Row(text: text, base: 258.5)]) }

/// Two centred rows.
func two(_ number: Int, _ first: String, _ second: String) -> Card {
  Card(number: number, rows: [Row(text: first, base: 227.5), Row(text: second, base: 289.5)])
}

/// The first row at the left end of a centred block, the second at its right end.
func stepped(_ number: Int, _ first: String, _ second: String, block: CGFloat) -> Card {
  Card(number: number, rows: [
    Row(text: first, edge: .left, x: 320 - block / 2, base: 227.5),
    Row(text: second, edge: .right, x: 320 + block / 2, base: 289.5),
  ])
}

/// A date with the time below it, both flush right.
func date(_ number: Int, _ day: String, _ time: String) -> Card {
  let half = min(natural(day, SIZE) * SQUEEZE, WIDEST) / 2
  return Card(number: number, rows: [
    Row(text: day, edge: .right, x: 320 + half, base: 227.5),
    Row(text: time, edge: .right, x: 320 + half, base: 289.5),
  ])
}

/// A caption over a scene, on see-through black.
func caption(_ number: Int, _ text: String) -> Card {
  Card(number: number, rows: [Row(text: text, base: 265, size: 60, width: WIDEST)], ground: 128 / 255)
}

/// The small "CAPÍTULO" of the title cards.
func label(_ text: String, _ edge: Edge, _ x: CGFloat, _ base: CGFloat) -> Row {
  Row(text: text, edge: edge, x: x, base: base, squeeze: 0.765)
}

func title(_ text: String, _ edge: Edge, _ x: CGFloat, _ base: CGFloat, size: CGFloat, width: CGFloat) -> Row {
  Row(text: text, edge: edge, x: x, base: base, size: size, width: width)
}

let cards: [Card] = [
  one(801, "Inspección de la escena del crimen"),
  one(802, "Toma de declaraciones"),

  // Chapter 1
  Card(number: 804, rows: [
    label("CAPÍTULO 1", .left, 34, 84),
    title("EL ATAQUE", .left, 30, 242, size: 196, width: 512),
    title("DEL ÁNGEL", .left, 30, 444, size: 196, width: 580),
  ]),
  one(805, "En el año 2015 d. C."),
  one(806, "3 de abril, 13:05"),
  one(807, "Ese mismo día, 13:30"),
  one(808, "Comienza la persecución"),
  one(810, "Ese mismo día, 14:05"),
  one(811, "Ese mismo día, 14:47"),
  one(812, "Se produce un asesinato"),
  two(813, "3 de abril, 14:47", "Se produce un asesinato"),
  stepped(814, "14:49, Shinji Ikari es nombrado", "Investigador Anti-Ángel", block: 588),
  one(815, "14:50, comienza la investigación"),
  one(816, "Ese mismo día, 15:00"),
  two(817, "Ese mismo día, 15:10", "Frente al aula de arte"),
  one(818, "Ese mismo día, 15:45"),
  one(819, "Ese mismo día, 16:28"),
  one(820, "4 de abril, 09:00"),
  two(821, "Cuartel General de NERV", "Despacho del comandante"),
  one(823, "4 de abril, 09:45"),
  one(825, "4 de abril, 10:00"),
  two(826, "Noveno Tribunal de SEELE", "Juicio de Ángel"),
  one(827, "Ese mismo día, a la misma hora"),
  one(828, "Ese mismo día, 10:05"),
  one(829, "Ese mismo día, 10:15"),
  one(830, "Ese mismo día, 10:20"),
  one(831, "Ese mismo día, 10:30"),
  two(833, "Juicio de Ángel de Rei Ayanami", "Se abre la sesión"),
  Card(number: 834, rows: [Row(text: "Continuará", edge: .right, x: 616, base: 444, size: 84, squeeze: 0.63)]),

  // Chapter 2
  Card(number: 840, rows: [
    title("UNA OBRA", .left, 26, 176, size: 184, width: 588),
    title("MUSICAL", .right, 614, 330, size: 184, width: 470),
    label("CAPÍTULO", .left, 30, 397),
    Row(text: "2", edge: .left, x: 30, base: 444),
  ]),
  one(856, "La detención vence en 11 horas"),
  one(858, "La detención vence en 10 horas"),
  one(860, "La detención vence en 9 horas"),
  one(862, "La detención vence en 8 horas"),
  one(864, "La detención vence en 2 horas"),
  stepped(867, "12:00", "Base secreta de Omaezaki", block: 482),
  stepped(868, "14:00", "Base secreta de Omaezaki", block: 482),

  // Chapter 3
  Card(number: 869, rows: [
    label("CAPÍTULO 3", .right, 614, 78),
    title("ASUKA", .left, 25, 194, size: 142, width: 340),
    title("LLEGA...", .left, 25, 310, size: 142, width: 420),
    title("¿MAÑANA?", .left, 25, 450, size: 142, width: 590),
  ]),
  stepped(870, "Ese mismo día, 15:42", "Cielo sobre Tokio-3", block: 440),
  two(871, "Al día siguiente", "Tokio-3, Nuevo Kichijoji"),
  two(873, "20:00, Cuartel General de NERV", "Sala de reuniones"),
  two(874, "Al día siguiente, 10:30", "Nuevo Kichijoji"),

  // Chapter 4
  two(877, "Afueras de Tokio-3", "Monte Nuevo Takao"),
  stepped(878, "Base de NERV en Nuevo Takao", "Campo de pruebas de activación", block: 588),
  Card(number: 932, rows: [
    title("EN LA", .left, 25, 112, size: 106, width: 210),
    title("MONTAÑA", .left, 25, 272, size: 166, width: 590),
    title("INMÓVIL", .right, 615, 444, size: 166, width: 370),
    label("CAPÍTULO", .left, 26, 397),
    Row(text: "4", edge: .left, x: 26, base: 444),
  ]),
  one(880, "A la mañana siguiente, 09:40"),
  one(883, "Al día siguiente, 08:30"),
  one(885, "Comienza la investigación"),

  // Chapter 5
  Card(number: 887, rows: [
    label("CAPÍTULO 5", .centre, 320, 72),
    title("LA BESTIA QUE", .left, 90, 164, size: 88, width: 460),
    title("GRITÓ “YO”", .left, 90, 254, size: 88, width: 345),
    title("EN EL CORAZÓN", .left, 90, 344, size: 88, width: 460),
    title("DEL TRIBUNAL", .left, 90, 434, size: 88, width: 460),
  ]),
  date(888, "20 de octubre", "10:00"),
  date(889, "21 de octubre", "13:05"),
  one(890, "Habitación de Shinji"),
  date(892, "21 de octubre", "18:35"),
  date(893, "21 de octubre", "22:02"),
  two(894, "Cuartel General de NERV", "Despacho del comandante"),
  date(895, "22 de octubre de 2015", "Tokio-3"),
  one(896, "Ese mismo día, 12:00"),
  stepped(897, "Noveno Tribunal de SEELE", "Juicio de Ángel de Gendo Ikari", block: 588),
  one(899, "Respuesta a los cargos"),
  one(900, "Interrogatorio de Gendo Ikari"),
  stepped(901, "En el año 2015—", "Gendo Ikari, muerto", block: 420),
  one(902, "Se produce el Tercer Impacto"),
  one(903, "Testimonio de Ritsuko Akagi"),
  one(905, "Prueba: reproducción de audio"),
  stepped(906, "Juicio de Ángel de Gendo Ikari", "Sesión en receso", block: 560),
  two(907, "Noveno Tribunal de SEELE", "Sala de espera"),
  date(908, "31 de octubre", "00:09"),
  date(910, "31 de octubre", "00:13"),
  one(911, "Gendo Ikari, muerto"),
  date(912, "31 de octubre", "08:00"),
  date(913, "31 de octubre", "09:00"),
  date(914, "31 de octubre", "10:45"),
  date(915, "31 de octubre", "23:30"),
  one(917, "Comienza el salvamento"),
  one(918, "Fracasa el salvamento"),
  one(919, "1 de noviembre, 01:11"), // the Japanese card has 13:11 by mistake, the script says 1:11
  one(920, "Shinji Ikari regresa con vida"),
  one(921, "1 de noviembre, 13:00"),
  one(922, "Noveno Tribunal de SEELE"),
  two(923, "Juicio de Ángel de Hideaki Katsuragi", "Se abre la sesión"),
  one(925, "Lectura de la acusación"),
  one(926, "Aviso del derecho a guardar silencio"),
  one(927, "Interrogatorio de testigos"),
  one(929, "2 de noviembre, 21:00"),

  // Final chapter
  Card(number: 930, rows: [
    label("CAPÍTULO FINAL", .left, 53, 86),
    title("NAGISA", .right, 597, 430, size: 170, width: 371),
  ]),
  one(931, "Unos días después"),

  caption(934, "Estación de Nuevo Kichijoji, salida norte"),
  caption(935, "Estación de Nuevo Kichijoji, salida sur"),
  one(936, "Al día siguiente, 10:00"),
]

/// The gallery's small pictures, reduced from the cards.
let thumbnails = [804]
let THUMBNAIL = (width: 147, height: 110)

func line(_ text: String, _ size: CGFloat) -> CTLine {
  let font = CTFontCreateWithName(FONT as CFString, size, nil)
  let words = NSMutableAttributedString(string: text, attributes: [
    NSAttributedString.Key(kCTFontAttributeName as String): font,
    NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: 1, green: 1, blue: 1, alpha: 1),
  ])
  // The font's ¿ hangs below the line, made for small letters. Between capitals it stands on the line.
  if text.hasPrefix("¿"), text == text.uppercased() {
    var letter = Array("¿".utf16), glyph: CGGlyph = 0
    CTFontGetGlyphsForCharacters(font, &letter, &glyph, 1)
    let drop = CTFontGetBoundingRectsForGlyphs(font, .horizontal, &glyph, nil, 1).minY
    words.addAttribute(NSAttributedString.Key(kCTBaselineOffsetAttributeName as String), value: -drop, range: NSRange(location: 0, length: 1))
  }
  return CTLineCreateWithAttributedString(words)
}

func natural(_ text: String, _ size: CGFloat) -> CGFloat { CGFloat(CTLineGetTypographicBounds(line(text, size), nil, nil, nil)) }

func canvas(_ width: Int, _ height: Int) -> CGContext {
  CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}

func draw(_ card: Card) -> CGImage {
  let picture = canvas(WIDTH, HEIGHT)
  picture.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: card.ground))
  picture.fill(CGRect(x: 0, y: 0, width: WIDTH, height: HEIGHT))
  picture.setShouldSmoothFonts(false)
  for row in card.rows {
    let length = natural(row.text, row.size)
    let width = row.width ?? min(length * row.squeeze, WIDEST)
    let left = switch row.edge { case .left: row.x; case .centre: row.x - width / 2; case .right: row.x - width }
    picture.saveGState()
    picture.translateBy(x: left, y: CGFloat(HEIGHT) - row.base)
    picture.scaleBy(x: width / length, y: 1)
    picture.textPosition = .zero
    CTLineDraw(line(row.text, row.size), picture)
    picture.restoreGState()
  }
  return picture.makeImage()!
}

func reduce(_ image: CGImage) -> CGImage {
  let picture = canvas(THUMBNAIL.width, THUMBNAIL.height)
  picture.interpolationQuality = .medium
  picture.draw(image, in: CGRect(x: 0, y: 0, width: THUMBNAIL.width, height: THUMBNAIL.height))
  return picture.makeImage()!
}

func save(_ image: CGImage, _ folder: URL, _ number: Int) throws {
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  let file = folder.appendingPathComponent("\(number).png")
  guard let out = CGImageDestinationCreateWithURL(file as CFURL, "public.png" as CFString, 1, nil) else { throw CocoaError(.fileWriteUnknown) }
  CGImageDestinationAddImage(out, image, nil)
  if !CGImageDestinationFinalize(out) { throw CocoaError(.fileWriteUnknown) }
}

let own = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let pictures = CommandLine.arguments.count > 1
  ? URL(fileURLWithPath: CommandLine.arguments[1])
  : own.appendingPathComponent("text/es/pictures")
for card in cards {
  let image = draw(card)
  try save(image, pictures.appendingPathComponent("tex/cg"), card.number)
  if thumbnails.contains(card.number) { try save(reduce(image), pictures.appendingPathComponent("tex/tcg"), card.number) }
}
print("\(cards.count) cards in \(pictures.path)")
