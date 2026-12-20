package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.URLEncoder

class CustomersViewModel(app: Application) : AndroidViewModel(app) {
    val message = MutableStateFlow<String?>(null)
    val loading = MutableStateFlow(false)
    val busy = MutableStateFlow(false)
    val query = MutableStateFlow("")
    val items = MutableStateFlow<List<JsonObject>>(emptyList())
    val detail = MutableStateFlow<JsonObject?>(null)
    val groomers = MutableStateFlow<List<GroomerOpt>>(emptyList())

    init {
        load()
        viewModelScope.launch {
            runCatching { Net.get("/api/groomers").asItemList().map { GroomerOpt(it.int("id"), it.str("name")) } }
                .onSuccess { groomers.value = it }
        }
    }

    fun load() {
        loading.value = true
        viewModelScope.launch {
            try {
                val enc = URLEncoder.encode(query.value.trim(), "UTF-8")
                items.value = Net.get("/api/customers?q=$enc&page_size=40").asItemList()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "客户加载失败"
            } finally {
                loading.value = false
            }
        }
    }

    fun setQuery(q: String) {
        query.value = q
    }

    fun search() = load()

    fun openDetail(id: Int) {
        busy.value = true
        viewModelScope.launch {
            try {
                detail.value = Net.getObj("/api/customers/$id")
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "客户详情加载失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun closeDetail() { detail.value = null }

    private fun reloadDetail(id: Int) {
        viewModelScope.launch {
            runCatching { Net.getObj("/api/customers/$id") }.onSuccess { detail.value = it }
        }
    }

    fun createCustomer(name: String, phone: String, wechat: String) {
        if (busy.value) return
        if (name.isBlank() || phone.isBlank()) { message.value = "请填写客户姓名和手机号"; return }
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("name", name.trim())
                    put("phone", phone.trim())
                    if (wechat.isNotBlank()) put("wechat", wechat.trim())
                }
                val r = Net.postObj("/api/customers", body)
                message.value = "客户已创建"
                load()
                openDetail(r.int("id"))
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "创建客户失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun savePet(
        customerId: Int,
        petId: Int?,
        name: String,
        species: String,
        breed: String,
        weightKg: String,
        defaultGroomerId: Int?,
    ) {
        if (busy.value) return
        if (name.isBlank()) { message.value = "请填写宠物名字"; return }
        val weight = weightKg.trim()
        if (weight.isNotBlank() && weight.toDoubleOrNull() == null) { message.value = "体重请填写数字（kg），可留空"; return }
        val gid = defaultGroomerId ?: 0
        val body = buildJsonObject {
            put("name", name.trim())
            put("species", species)
            put("breed", breed.trim())
            put("weight_kg", if (weight.isBlank()) JsonNull else kotlinx.serialization.json.JsonPrimitive(weight.toDouble()))
            put("default_groomer_id", gid)
        }
        busy.value = true
        viewModelScope.launch {
            try {
                if (petId == null) Net.post("/api/customers/$customerId/pets", body)
                else Net.put("/api/pets/$petId", body)
                message.value = if (petId == null) "宠物已添加" else "宠物资料已更新"
                reloadDetail(customerId)
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "保存宠物失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun clearMessage() { message.value = null }
}
