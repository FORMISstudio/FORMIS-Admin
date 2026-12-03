import UIKit
import WebKit

private final class WeakScriptBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var target: WKScriptMessageHandlerWithReply?

    init(target: WKScriptMessageHandlerWithReply) {
        self.target = target
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let target = target else {
            replyHandler(nil, "Bridge unavailable")
            return
        }
        target.userContentController(userContentController, didReceive: message, replyHandler: replyHandler)
    }
}

final class RootWebViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    private var webView: WKWebView!
    private var watchdogTimer: Timer?
    private var hadActiveSession = false

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let bg = UIColor(red: 5.0 / 255.0, green: 5.0 / 255.0, blue: 5.0 / 255.0, alpha: 1.0)
        view.backgroundColor = bg

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalSchemeHandler(), forURLScheme: "app")
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.websiteDataStore = .default()
        config.userContentController.addScriptMessageHandler(
            WeakScriptBridge(target: self),
            contentWorld: .page,
            name: "formisNative"
        )

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsLinkPreview = false

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        registerLifecycleNotifications()
        startSessionWatchdog()

        if let startUrl = URL(string: "app://formis.local/index.html") {
            webView.load(URLRequest(url: startUrl))
        }
    }

    private func registerLifecycleNotifications() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleDidBecomeActive),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleWillResignActive),
            name: UIApplication.willResignActiveNotification,
            object: nil
        )
    }

    @objc private func handleDidBecomeActive() {
        dispatchToWeb(event: "window:focus", boolArg: true)
    }

    @objc private func handleWillResignActive() {
        dispatchToWeb(event: "window:focus", boolArg: false)
    }

    private func startSessionWatchdog() {
        hadActiveSession = (KeychainStore.shared.loadSession() != nil)
        watchdogTimer = Timer.scheduledTimer(withTimeInterval: 15.0, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            let nowActive = (KeychainStore.shared.loadSession() != nil)
            if self.hadActiveSession && !nowActive {
                self.dispatchToWeb(event: "session:expired", boolArg: false)
            }
            self.hadActiveSession = nowActive
        }
    }

    private func dispatchToWeb(event: String, boolArg: Bool) {
        let js = "window.__formisNativeDispatch && window.__formisNativeDispatch('\(event)', \(boolArg ? "true" : "false"));"
        DispatchQueue.main.async { [weak self] in
            self?.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url,
              let scheme = url.scheme?.lowercased() else {
            decisionHandler(.cancel)
            return
        }
        if scheme == "app" {
            decisionHandler(.allow)
            return
        }
        if scheme == "https" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        decisionHandler(.cancel)
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard let dict = message.body as? [String: Any],
              let cmd = dict["cmd"] as? String else {
            replyHandler(["ok": false, "message": "Invalid bridge message."], nil)
            return
        }

        switch cmd {
        case "bootstrap":
            let version = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1.0.0"
            let sessionState = KeychainStore.shared.publicSessionState()
            hadActiveSession = ((sessionState["authenticated"] as? Bool) == true)
            replyHandler([
                "webAppUrl": KeychainStore.shared.readWebAppUrl(),
                "session": sessionState,
                "encryptionAvailable": true,
                "version": version
            ], nil)

        case "saveWebAppUrl":
            let rawUrl = (dict["url"] as? String) ?? ""
            switch KeychainStore.shared.saveWebAppUrl(rawUrl) {
            case .success(let normalized):
                replyHandler(["ok": true, "webAppUrl": normalized], nil)
            case .failure(let err):
                replyHandler(["ok": false, "message": err.localizedDescription], nil)
            }

        case "invoke":
            let action = (dict["action"] as? String) ?? ""
            let payload = (dict["payload"] as? [String: Any]) ?? [:]
            AppsScriptClient.shared.invoke(action: action, payload: payload) { [weak self] response in
                DispatchQueue.main.async {
                    if action == "verify", (response["ok"] as? Bool) == true {
                        self?.hadActiveSession = true
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                    } else if action == "logout" || (response["errorCode"] as? String) == "UNAUTHORIZED" {
                        self?.hadActiveSession = false
                    }
                    replyHandler(response, nil)
                }
            }

        case "openExternal":
            let rawUrl = (dict["url"] as? String) ?? ""
            guard let parsed = URL(string: rawUrl), parsed.scheme?.lowercased() == "https" else {
                replyHandler(["ok": false, "message": "Only https:// links can be opened externally."], nil)
                return
            }
            UIApplication.shared.open(parsed, options: [:]) { success in
                replyHandler(["ok": success], nil)
            }

        case "copyText":
            let text = (dict["text"] as? String) ?? ""
            UIPasteboard.general.string = text
            replyHandler(["ok": true], nil)

        case "haptic":
            let styleName = (dict["style"] as? String) ?? "light"
            let feedbackStyle: UIImpactFeedbackGenerator.FeedbackStyle = (styleName == "medium") ? .medium : .light
            let generator = UIImpactFeedbackGenerator(style: feedbackStyle)
            generator.impactOccurred()
            replyHandler(["ok": true], nil)

        default:
            replyHandler(["ok": false, "message": "Unknown command."], nil)
        }
    }

    deinit {
        watchdogTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }
}
