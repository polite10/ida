// docs/kilavuz/sayfa_bul.swift — PDF'te bölüm işaretlerinin (QQnnQQ) sayfa numarasını yazar (derle.py kullanır).
// Kullanım: swift sayfa_bul.swift <pdf>     Çıktı satırı: "QQ07QQ 23"; son satır "TOPLAM <sayfa sayısı>".
import Foundation
import PDFKit

guard CommandLine.arguments.count == 2, let belge = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else {
    FileHandle.standardError.write("kullanım: swift sayfa_bul.swift <pdf>\n".data(using: .utf8)!)
    exit(2)
}
let desen = try! NSRegularExpression(pattern: "QQ[0-9]{2}QQ")
var gorulen = Set<String>()
for i in 0..<belge.pageCount {
    guard let ham = belge.page(at: i)?.string else { continue }
    // Harf aralığı işareti parçalayabilir: boşlukları atıp ara.
    let metin = ham.components(separatedBy: .whitespacesAndNewlines).joined()
    let ns = metin as NSString
    for e in desen.matches(in: metin, range: NSRange(location: 0, length: ns.length)) {
        let isaret = ns.substring(with: e.range)
        if !gorulen.contains(isaret) {
            gorulen.insert(isaret)
            print("\(isaret) \(i + 1)")
        }
    }
}
print("TOPLAM \(belge.pageCount)")
