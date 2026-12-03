import Foundation
import WebKit

final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let requestUrl = urlSchemeTask.request.url,
              let bundleRoot = Bundle.main.resourceURL?.appendingPathComponent("WebApp", isDirectory: true) else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }

        var relativePath = requestUrl.path
        if relativePath.isEmpty || relativePath == "/" {
            relativePath = "/index.html"
        }
        while relativePath.hasPrefix("/") {
            relativePath.removeFirst()
        }

        let candidateUrl = bundleRoot.appendingPathComponent(relativePath).standardizedFileURL
        let rootStandardized = bundleRoot.standardizedFileURL

        guard candidateUrl.path.hasPrefix(rootStandardized.path),
              FileManager.default.fileExists(atPath: candidateUrl.path),
              let fileData = try? Data(contentsOf: candidateUrl) else {
            if let notFound = HTTPURLResponse(
                url: requestUrl,
                statusCode: 404,
                httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": "text/plain; charset=utf-8"]
            ) {
                urlSchemeTask.didReceive(notFound)
                urlSchemeTask.didReceive(Data("Not found".utf8))
                urlSchemeTask.didFinish()
            } else {
                urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            }
            return
        }

        let mime = mimeType(forExtension: candidateUrl.pathExtension.lowercased())
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": "\(fileData.count)",
            "Access-Control-Allow-Origin": "app://formis.local",
            "Cache-Control": "no-cache"
        ]

        if let response = HTTPURLResponse(
            url: requestUrl,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) {
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(fileData)
            urlSchemeTask.didFinish()
        } else {
            urlSchemeTask.didFailWithError(URLError(.cannotDecodeRawData))
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private func mimeType(forExtension ext: String) -> String {
        switch ext {
        case "html":
            return "text/html; charset=utf-8"
        case "css":
            return "text/css; charset=utf-8"
        case "js":
            return "application/javascript; charset=utf-8"
        case "json":
            return "application/json; charset=utf-8"
        case "woff2":
            return "font/woff2"
        case "png":
            return "image/png"
        case "svg":
            return "image/svg+xml"
        case "ico":
            return "image/x-icon"
        default:
            return "application/octet-stream"
        }
    }
}
