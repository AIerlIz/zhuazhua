package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.PerformanceResponse
import com.zhuazhua.staff.data.get
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

class ProfileViewModel(app: Application) : AndroidViewModel(app) {
    data class UiState(
        val month: String = Format.todayStr().substring(0, 7),
        val loading: Boolean = false,
        val refreshing: Boolean = false,
        val data: PerformanceResponse? = null,
        val error: String? = null,
    )

    val state = MutableStateFlow(UiState())
    val message = MutableStateFlow<String?>(null)
    private var reqSeq = 0

    init {
        load()
    }

    fun load(month: String = state.value.month, refresh: Boolean = false) {
        val seq = ++reqSeq
        val cur = state.value
        state.value = cur.copy(
            month = month,
            loading = true,
            refreshing = refresh,
            error = null,
            data = if (month != cur.month) null else cur.data,
        )
        viewModelScope.launch {
            try {
                val r = Api.get<PerformanceResponse>("/api/app/me/performance?month=$month")
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(data = r, loading = false, refreshing = false, error = null)
            } catch (e: Exception) {
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = (e as? ApiException)?.message ?: "加载失败，请检查网络",
                )
            }
        }
    }

    fun shiftMonth(delta: Long) {
        load(Format.monthAdd(state.value.month, delta))
    }

    fun currentMonth() {
        load(Format.todayStr().substring(0, 7))
    }

    fun clearMessage() {
        message.value = null
    }
}
