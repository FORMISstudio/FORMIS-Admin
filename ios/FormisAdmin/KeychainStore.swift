import Foundation
import Security

struct AdminProfile: Codable {
    let username: String
    let role: String
}

struct StoredSession: Codable {
    let token: String
    let admin: AdminProfile
    let expiresAt: String
}

final class KeychainStore {
    static let shared = KeychainStore()

    private let serviceName = "space.formis.admin"
    private let sessionAccount = "admin_session_v1"
    private let urlDefaultsKey = "formis_webapp_url_v1"

    private init() {}

    func validateAppsScriptUrl(_ rawUrl: String) -> (valid: Bool, normalized: String, message: String) {
        let trimmed = rawUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return (true, "", "")
        }
        guard let components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              let host = components.host?.lowercased(),
              let url = components.url else {
            return (false, "", "Enter a valid HTTPS URL.")
        }
        if scheme != "https" {
            return (false, "", "Apps Script Web App URL must use https://")
        }
        let allowedHost = (host == "script.google.com" || host == "script.googleusercontent.com")
        if !allowedHost {
            return (false, "", "URL host must be script.google.com")
        }
        return (true, url.absoluteString, "")
    }

    func readWebAppUrl() -> String {
        let raw = UserDefaults.standard.string(forKey: urlDefaultsKey) ?? ""
        let check = validateAppsScriptUrl(raw)
        return check.valid ? check.normalized : ""
    }

    func saveWebAppUrl(_ rawUrl: String) -> Result<String, NSError> {
        let check = validateAppsScriptUrl(rawUrl)
        if !check.valid {
            return .failure(NSError(domain: "FormisConfig", code: 1, userInfo: [NSLocalizedDescriptionKey: check.message]))
        }
        UserDefaults.standard.set(check.normalized, forKey: urlDefaultsKey)
        return .success(check.normalized)
    }

    func saveSession(_ session: StoredSession) {
        if session.token.isEmpty {
            clearSession()
            return
        }
        guard let encoded = try? JSONEncoder().encode(session) else {
            return
        }
        clearSession()
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: sessionAccount,
            kSecValueData as String: encoded,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    func loadSession() -> StoredSession? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: sessionAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess,
              let data = result as? Data,
              let decoded = try? JSONDecoder().decode(StoredSession.self, from: data),
              !decoded.token.isEmpty else {
            return nil
        }
        if !isFutureIsoDate(decoded.expiresAt) {
            clearSession()
            return nil
        }
        return decoded
    }

    func clearSession() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: sessionAccount
        ]
        SecItemDelete(query as CFDictionary)
    }

    func publicSessionState() -> [String: Any] {
        guard let session = loadSession() else {
            return [
                "authenticated": false,
                "admin": NSNull(),
                "expiresAt": NSNull()
            ]
        }
        return [
            "authenticated": true,
            "admin": [
                "username": session.admin.username,
                "role": session.admin.role
            ],
            "expiresAt": session.expiresAt
        ]
    }

    private func isFutureIsoDate(_ isoString: String) -> Bool {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: isoString) {
            return date.timeIntervalSinceNow > 0
        }
        let standard = ISO8601DateFormatter()
        standard.formatOptions = [.withInternetDateTime]
        if let date = standard.date(from: isoString) {
            return date.timeIntervalSinceNow > 0
        }
        return false
    }
}
