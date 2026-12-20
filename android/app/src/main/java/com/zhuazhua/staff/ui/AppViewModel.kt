package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.LoginBody
import com.zhuazhua.staff.data.LoginResponse
import com.zhuazhua.staff.data.MeResponse
import com.zhuazhua.staff.data.Session
import com.zhuazhua.staff.data.SessionStore
import com.zhuazhua.staff.data.get
import com.zhuazhua.staff.data.postJson
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val sessionStore = SessionStore(app)

    /** null 表示正在读取本地登录状态。 */
    val session = MutableStateFlow<Session?>(null)
    val authBusy = MutableStateFlow(false)
    val authError = MutableStateFlow<String?>(null)
    val authNotice = MutableStateFlow<String?>(null)

    init {
        Api.onUnauthorized = { failedToken ->
            viewModelScope.launch { handleExpired(failedToken) }
        }
        viewModelScope.launch {
            val first = sessionStore.flow.first()
            applySession(first)
            if (session.value == null) session.value = first
            sessionStore.flow.drop(1).collectLatest { s ->
                applySession(s)
                session.value = s
            }
        }
    }

    private fun applySession(s: Session) {
        Api.baseUrl = s.serverUrl
        Api.token = s.token.ifBlank { null }
    }

    private suspend fun handleExpired(failedToken: String?) {
        val cur = session.value ?: return
        if (cur.token.isBlank()) return
        // 仅当失败的是当前会话的令牌时才清理登录态：旧令牌的迟到 401 不应踢掉刚重新登录的新会话
        if (failedToken == null || failedToken != cur.token) return
        sessionStore.clearLogin()
        Api.token = null
        authNotice.value = "登录已过期，请重新登录"
    }

    fun login(rawUrl: String, username: String, password: String) {
        if (authBusy.value) return
        val url = Format.normalizeServerUrl(rawUrl)
        if (!Format.isValidServerUrl(url)) {
            authError.value = "请填写正确的服务器地址，例如 https://zhuazhua.aierliz.top:8443"
            return
        }
        if (username.isBlank() || password.isEmpty()) {
            authError.value = "请输入员工账号和密码"
            return
        }
        authBusy.value = true
        authError.value = null
        authNotice.value = null
        viewModelScope.launch {
            try {
                Api.baseUrl = url
                Api.token = null
                val res = Api.postJson<LoginResponse, LoginBody>("/api/auth/login", LoginBody(username.trim(), password, "app"))
                if (res.token.isBlank()) throw ApiException(0, "NO_TOKEN", "登录失败：服务器未返回凭证")
                Api.token = res.token
                val me = runCatching { Api.get<MeResponse>("/api/auth/me") }.getOrNull()
                val user = me?.user ?: res.user
                val store = me?.store
                val s = Session(serverUrl = url, token = res.token, user = user, store = store)
                sessionStore.saveLogin(url, res.token, user, store)
                session.value = s
            } catch (e: ApiException) {
                Api.token = null
                authError.value = e.message ?: "登录失败"
            } catch (e: Exception) {
                Api.token = null
                authError.value = "登录失败：${e.message ?: "未知错误"}"
            } finally {
                authBusy.value = false
            }
        }
    }

    fun clearAuthError() {
        authError.value = null
    }

    fun logout() {
        val base = Api.baseUrl
        val tk = Api.token
        // 先清本地登录态并立即回到登录页（不等待网络）；注销请求异步尽力发送，离线/超时也不影响退出
        viewModelScope.launch {
            sessionStore.clearLogin()
            Api.token = null
            authNotice.value = null
        }
        viewModelScope.launch { Api.fireAndForget("POST", "/api/auth/logout", base, tk) }
    }

    /** 切换服务器并退出登录，回到登录页后需重新登录。 */
    fun switchServer(rawUrl: String, onError: (String) -> Unit) {
        val url = Format.normalizeServerUrl(rawUrl)
        if (!Format.isValidServerUrl(url)) {
            onError("请填写正确的服务器地址，例如 https://zhuazhua.aierliz.top:8443")
            return
        }
        val base = Api.baseUrl
        val tk = Api.token
        viewModelScope.launch {
            // 原子写入：清除登录态的同时保存新服务器地址
            sessionStore.clearLoginAndServer(url)
            Api.token = null
            authNotice.value = "已切换服务器，请使用新地址重新登录"
        }
        viewModelScope.launch { Api.fireAndForget("POST", "/api/auth/logout", base, tk) }
    }
}
