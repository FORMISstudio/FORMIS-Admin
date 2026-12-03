import Foundation

private final class AppsScriptRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let redirectUrl = request.url else {
            completionHandler(nil)
            return
        }
        let code = response.statusCode
        if code == 301 || code == 302 || code == 303 {
            var getReq = URLRequest(url: redirectUrl, timeoutInterval: 55)
            getReq.httpMethod = "GET"
            getReq.httpBody = nil
            getReq.setValue("application/json", forHTTPHeaderField: "Accept")
            completionHandler(getReq)
            return
        }
        completionHandler(request)
    }
}

final class AppsScriptClient {
    static let shared = AppsScriptClient()

    private let allowedActions: Set<String> = [
        "login",
        "verify",
        "logout",
        "dashboard.stats",
        "orders.list",
        "orders.update",
        "orders.create",
        "orders.delete",
        "tickets.list",
        "tickets.reply",
        "table.list",
        "table.update",
        "table.insert",
        "table.delete",
        "log.list"
    ]

    private let publicActions: Set<String> = ["login", "verify"]
    private let session: URLSession
    private let redirectDelegate = AppsScriptRedirectDelegate()

    private init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 55
        config.timeoutIntervalForResource = 60
        config.httpShouldSetCookies = false
        self.session = URLSession(configuration: config, delegate: redirectDelegate, delegateQueue: nil)
    }

    func invoke(action: String, payload: [String: Any], completion: @escaping ([String: Any]) -> Void) {
        if !allowedActions.contains(action) {
            completion([
                "ok": false,
                "errorCode": "FORBIDDEN_ACTION",
                "message": "Action is not permitted."
            ])
            return
        }

        let webAppUrl = KeychainStore.shared.readWebAppUrl()
        if webAppUrl.isEmpty {
            if action == "logout" {
                KeychainStore.shared.clearSession()
                completion(["ok": true])
                return
            }
            completion([
                "ok": false,
                "errorCode": "MISSING_URL",
                "message": "Set your Google Apps Script Web App URL first."
            ])
            return
        }

        var body = payload
        body["action"] = action

        if !publicActions.contains(action) {
            guard let stored = KeychainStore.shared.loadSession() else {
                if action == "logout" {
                    completion(["ok": true])
                    return
                }
                completion([
                    "ok": false,
                    "errorCode": "UNAUTHORIZED",
                    "message": "Your session has expired. Please sign in again."
                ])
                return
            }
            body["token"] = stored.token
        }

        guard let endpoint = URL(string: webAppUrl),
              let jsonData = try? JSONSerialization.data(withJSONObject: body, options: []) else {
            completion([
                "ok": false,
                "errorCode": "INVALID_INPUT",
                "message": "Failed to serialize request payload."
            ])
            return
        }

        var request = URLRequest(url: endpoint, timeoutInterval: 55)
        request.httpMethod = "POST"
        request.setValue("text/plain;charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = jsonData

        let task = session.dataTask(with: request) { data, response, error in
            if let urlErr = error as? URLError {
                let timedOut = (urlErr.code == .timedOut)
                completion([
                    "ok": false,
                    "errorCode": timedOut ? "NETWORK_TIMEOUT" : "NETWORK_OFFLINE",
                    "message": timedOut
                        ? "Request timed out waiting for Google Apps Script."
                        : "Network unreachable. Your unsaved edits are preserved locally."
                ])
                return
            }

            if error != nil {
                completion([
                    "ok": false,
                    "errorCode": "NETWORK_OFFLINE",
                    "message": "Network error. Your unsaved edits are preserved locally."
                ])
                return
            }

            if let httpResp = response as? HTTPURLResponse, httpResp.statusCode >= 400 {
                completion([
                    "ok": false,
                    "errorCode": "HTTP_ERROR",
                    "message": "Backend returned HTTP \(httpResp.statusCode)."
                ])
                return
            }

            guard let rawData = data,
                  let parsed = try? JSONSerialization.jsonObject(with: rawData, options: []) as? [String: Any] else {
                completion([
                    "ok": false,
                    "errorCode": "INVALID_JSON",
                    "message": "Apps Script returned a non-JSON page. Check deployment permissions."
                ])
                return
            }

            var finalResult = parsed

            if action == "verify",
               (parsed["ok"] as? Bool) == true,
               let token = parsed["token"] as? String {
                let adminDict = parsed["admin"] as? [String: Any]
                let username = (adminDict?["username"] as? String) ?? "admin"
                let role = (adminDict?["role"] as? String) ?? "admin"
                let expiresAt = (parsed["expiresAt"] as? String) ?? ""
                KeychainStore.shared.saveSession(
                    StoredSession(
                        token: token,
                        admin: AdminProfile(username: username, role: role),
                        expiresAt: expiresAt
                    )
                )
                finalResult.removeValue(forKey: "token")
            }

            if action == "logout" {
                KeychainStore.shared.clearSession()
                completion(["ok": true])
                return
            }

            if (parsed["errorCode"] as? String) == "UNAUTHORIZED" {
                KeychainStore.shared.clearSession()
            }

            completion(finalResult)
        }
        task.resume()
    }
}
