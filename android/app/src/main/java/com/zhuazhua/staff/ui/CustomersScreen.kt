package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.dblOrNull
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.obj
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.util.Format
import kotlinx.serialization.json.JsonObject

private val speciesLabels = listOf("狗狗", "猫咪", "其他")
private val speciesKeys = listOf("dog", "cat", "other")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CustomersScreen(onBack: () -> Unit, vm: CustomersViewModel = viewModel()) {
    val message by vm.message.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val query by vm.query.collectAsStateWithLifecycle()
    val items by vm.items.collectAsStateWithLifecycle()
    val detail by vm.detail.collectAsStateWithLifecycle()
    val groomers by vm.groomers.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var newCustomerOpen by remember { mutableStateOf(false) }
    var petEditor by remember { mutableStateOf<Pair<Int, JsonObject?>?>(null) }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("客户与宠物档案", "可设置宠物体重与默认美容师，预约/收银自动匹配规格", onBack = onBack) {
            Box(Modifier.background(Color.White, RoundedCornerShape(10.dp)).clickable { newCustomerOpen = true }.padding(horizontal = 10.dp, vertical = 6.dp)) {
                Text("＋客户", color = TealDeep, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query,
                onValueChange = { vm.setQuery(it) },
                modifier = Modifier.weight(1f),
                singleLine = true,
                placeholder = { Text("搜索姓名或手机号", fontSize = 13.sp) },
                shape = RoundedCornerShape(12.dp),
            )
            PrimaryButton("搜索", { vm.search() }, enabled = !loading)
        }
        if (loading && items.isEmpty()) {
            LoadingBox()
        } else if (items.isEmpty()) {
            EmptyState("没有找到客户", "换个关键词，或点右上角「＋客户」新建")
        } else {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(items, key = { it.int("id") }) { c ->
                    ZzCard(Modifier.fillMaxWidth(), onClick = { vm.openDetail(c.int("id")) }) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(c.str("name"), color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                Text("积分 ${c.int("points_balance")}", color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Text(c.str("phone"), color = Ink2, fontSize = 13.sp)
                            Text("宠物：" + (c.objList("pets").joinToString("、") { p -> "${p.str("name")}（${Format.speciesLabel(p.str("species"))}）" }.ifBlank { "暂无" }), color = Muted, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }

    if (newCustomerOpen) {
        var name by remember { mutableStateOf("") }
        var phone by remember { mutableStateOf("") }
        var wechat by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) newCustomerOpen = false },
            containerColor = Color.White,
            title = { Text("新建客户", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("姓名", fontSize = 12.sp) }, shape = RoundedCornerShape(12.dp))
                    OutlinedTextField(value = phone, onValueChange = { phone = it.filter { ch -> ch.isDigit() } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("手机号（11 位）", fontSize = 12.sp) }, shape = RoundedCornerShape(12.dp))
                    OutlinedTextField(value = wechat, onValueChange = { wechat = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("微信号（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(12.dp))
                }
            },
            confirmButton = {
                TextButton(onClick = { vm.createCustomer(name, phone, wechat); newCustomerOpen = false }, enabled = !busy) { Text("创建", color = TealDeep, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { newCustomerOpen = false }) { Text("取消", color = Ink2) } },
        )
    }

    detail?.let { d ->
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val pets = d.objList("pets")
        ModalBottomSheet(onDismissRequest = { vm.closeDetail() }, sheetState = sheetState, containerColor = Bg) {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ZzAvatar(d.str("name"), size = 42.dp)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(d.str("name"), color = Ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                        Text("${d.str("phone")} · 积分 ${d.int("points_balance")}", color = Muted, fontSize = 12.5.sp)
                    }
                    PrimaryButton("添加宠物", { petEditor = d.int("id") to null })
                }
                if (pets.isEmpty()) {
                    Text("还没有宠物档案，点右上角「添加宠物」。", color = Muted, fontSize = 13.sp)
                }
                pets.forEach { p ->
                    ZzCard(Modifier.fillMaxWidth(), onClick = { petEditor = d.int("id") to p }) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(p.str("name"), color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                MiniTag(Format.speciesLabel(p.str("species")).ifBlank { "宠物" })
                            }
                            Text(
                                listOf(
                                    p.strOrNull("breed") ?: "",
                                    p.dblOrNull("weight_kg")?.let { "${it}kg" } ?: "未填体重",
                                    "默认美容师 " + (p.obj("default_groomer")?.str("name") ?: "未设置"),
                                ).filter { it.isNotBlank() }.joinToString(" · "),
                                color = Ink2,
                                fontSize = 12.5.sp,
                            )
                            p.obj("active_membership")?.let { m ->
                                Text("会员卡：${m.str("plan_name")}" + (m.strOrNull("expires_at")?.let { "（至 $it）" } ?: ""), color = TealDeep, fontSize = 12.sp)
                            }
                            Text("点击编辑宠物资料（体重/默认美容师）", color = Muted, fontSize = 11.5.sp)
                        }
                    }
                }
            }
        }
        petEditor?.let { pair ->
            val (cid, pet) = pair
            var name by remember(pet?.intOrNull("id")) { mutableStateOf(pet?.str("name") ?: "") }
            var species by remember(pet?.intOrNull("id")) { mutableStateOf(pet?.str("species") ?: "dog") }
            var breed by remember(pet?.intOrNull("id")) { mutableStateOf(pet?.str("breed") ?: "") }
            var weight by remember(pet?.intOrNull("id")) { mutableStateOf(pet?.dblOrNull("weight_kg")?.toString() ?: "") }
            var gid by remember(pet?.intOrNull("id")) { mutableStateOf(pet?.intOrNull("default_groomer_id")) }
            AlertDialog(
                onDismissRequest = { if (!busy) petEditor = null },
                containerColor = Color.White,
                title = { Text(if (pet == null) "添加宠物" else "编辑宠物", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
                text = {
                    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = name, onValueChange = { name = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("名字", fontSize = 12.sp) }, shape = RoundedCornerShape(12.dp))
                        FieldLabel("种类")
                        ChoiceRow(speciesLabels, speciesLabels[speciesKeys.indexOf(species).coerceAtLeast(0)]) { label ->
                            val idx = speciesLabels.indexOf(label)
                            if (idx >= 0) species = speciesKeys[idx]
                        }
                        OutlinedTextField(value = breed, onValueChange = { breed = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("品种（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(12.dp))
                        OutlinedTextField(value = weight, onValueChange = { weight = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("体重 kg（填写后预约/收银自动匹配规格）", fontSize = 11.5.sp) }, shape = RoundedCornerShape(12.dp))
                        FieldLabel("默认美容师（新建预约/收银自动带出）")
                        val gLabels = listOf("不设置") + groomers.map { it.name }
                        ChoiceRow(gLabels, groomers.firstOrNull { it.id == gid }?.name ?: "不设置") { label ->
                            gid = if (label == "不设置") null else groomers.firstOrNull { it.name == label }?.id
                        }
                    }
                },
                confirmButton = {
                    TextButton(
                        onClick = { vm.savePet(cid, pet?.intOrNull("id"), name, species, breed, weight, gid); petEditor = null },
                        enabled = !busy,
                    ) { Text("保存", color = TealDeep, fontWeight = FontWeight.Bold) }
                },
                dismissButton = { TextButton(onClick = { petEditor = null }) { Text("取消", color = Ink2) } },
            )
        }
    }
}
