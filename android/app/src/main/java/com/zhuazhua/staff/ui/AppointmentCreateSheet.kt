package com.zhuazhua.staff.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.util.Format

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateAppointmentSheet(vm: AppointmentsViewModel) {
    val customers by vm.customers.collectAsStateWithLifecycle()
    val query by vm.customerQuery.collectAsStateWithLifecycle()
    val selectedCustomer by vm.selectedCustomer.collectAsStateWithLifecycle()
    val selectedPet by vm.selectedPet.collectAsStateWithLifecycle()
    val services by vm.services.collectAsStateWithLifecycle()
    val groomers by vm.groomers.collectAsStateWithLifecycle()
    val selectedGroomerId by vm.selectedGroomerId.collectAsStateWithLifecycle()
    val groomerTouched by vm.groomerTouched.collectAsStateWithLifecycle()
    val selectedVariants by vm.selectedVariants.collectAsStateWithLifecycle()
    val variantHint by vm.variantHint.collectAsStateWithLifecycle()
    val catalogLoading by vm.catalogLoading.collectAsStateWithLifecycle()
    val busy by vm.createBusy.collectAsStateWithLifecycle()
    val state by vm.state.collectAsStateWithLifecycle()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val date = state.date.ifBlank { Format.todayStr() }
    var time by remember { mutableStateOf("10:00") }
    var notes by remember { mutableStateOf("") }

    ModalBottomSheet(onDismissRequest = { vm.closeCreate() }, sheetState = sheetState, containerColor = Bg) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 18.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("新建预约", color = Ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Text("日期 ${Format.monthDayLabel(date)} ${Format.weekdayShort(date)}（沿用当前选择的日期）", color = Muted, fontSize = 12.5.sp)

            FieldLabel("1. 选择客户")
            OutlinedTextField(
                value = query,
                onValueChange = { vm.searchCreateCustomers(it) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("输入客户姓名或手机号搜索", fontSize = 13.sp) },
                shape = RoundedCornerShape(12.dp),
            )
            if (customers.isNotEmpty()) {
                Column(
                    Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(12.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(12.dp)).verticalScroll(rememberScrollState()),
                ) {
                    customers.forEach { c ->
                        val active = selectedCustomer?.id == c.id
                        Row(
                            Modifier.fillMaxWidth().background(if (active) TealSoft else Color.White).clickable { vm.pickCreateCustomer(c) }.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(c.name, color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(c.phone, color = Muted, fontSize = 12.sp)
                            }
                            if (active) Text("已选", color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            } else {
                Text("没有找到客户，请先到「客户档案」新建客户；新客户可直接现场建档。", color = Muted, fontSize = 12.sp)
            }

            val cust = selectedCustomer
            if (cust != null) {
                FieldLabel("2. 选择宠物")
                if (cust.pets.isEmpty()) {
                    InfoNotice("该客户还没有宠物档案，请先到「客户档案」添加宠物。", tone = "warn")
                } else {
                    val petLabels = cust.pets.map { p -> "${p.name}（${p.desc}）" }
                    val selLabel = selectedPet?.let { p -> cust.pets.firstOrNull { it.id == p.id }?.let { "${it.name}（${it.desc}）" } } ?: ""
                    ChoiceRow(petLabels, selLabel, onSelect = { label ->
                        cust.pets.firstOrNull { "${it.name}（${it.desc}）" == label }?.let { vm.pickCreatePet(it) }
                    })
                }
            }

            val pet = selectedPet
            if (pet != null) {
                FieldLabel("3. 美容师（自动带出该宠物的默认美容师，可改选或指定不指派）")
                val noAssign = "不指定"
                val names = listOf(noAssign) + groomers.map { it.name }
                val selectedName = groomers.firstOrNull { it.id == selectedGroomerId }?.name ?: noAssign
                ChoiceRow(names, selectedName, onSelect = { name ->
                    if (name == noAssign) vm.pickGroomer(null)
                    else groomers.firstOrNull { it.name == name }?.let { vm.pickGroomer(it.id) }
                })
                if (!groomerTouched && selectedGroomerId != null) {
                    InfoNotice("已按该宠物的默认美容师自动选中，可改选其他美容师或「不指定」。")
                }

                FieldLabel("4. 选择服务与规格" + if (pet.hasWeight) "（匹配规格已置顶并默认选中）" else "")
                if (!variantHint.isNullOrBlank()) InfoNotice(variantHint ?: "", tone = "warn")
                if (catalogLoading) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(15.dp), color = Teal, strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("正在加载服务项目…", color = Muted, fontSize = 12.5.sp)
                    }
                }
                services.forEach { svc ->
                    val variants = vm.sortedVariants(svc)
                    val chosen = selectedVariants[svc.id]
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(12.dp)).padding(10.dp),
                    ) {
                        Text(svc.name, color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(6.dp))
                        variants.forEach { v ->
                            val active = chosen == v.id
                            val matches = vm.variantMatchesPet(v)
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 2.dp).clip(RoundedCornerShape(10.dp))
                                    .background(if (active) TealSoft else Color(0xFFF6F8F7))
                                    .clickable { vm.pickVariant(svc.id, v.id) }
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        v.name + if (v.specLabel.isNotBlank()) " · ${v.specLabel}" else "",
                                        color = if (active) TealDeep else Ink,
                                        fontSize = 13.sp,
                                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                    )
                                    val matchText = when (matches) {
                                        true -> " · 匹配该宠物"
                                        false -> " · 与该宠物体重/种类不匹配"
                                        null -> ""
                                    }
                                    Text(
                                        "${Format.yuan(v.priceCents)} · ${v.durationMinutes} 分钟$matchText",
                                        color = when (matches) {
                                            true -> OkInk
                                            false -> WarnInk
                                            null -> Muted
                                        },
                                        fontSize = 11.5.sp,
                                    )
                                }
                                if (active) Text("已选", color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            FieldLabel("5. 预约时间与备注")
            OutlinedTextField(
                value = time,
                onValueChange = { time = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("时间（24 小时制 HH:mm）", fontSize = 12.sp) },
                placeholder = { Text("如 10:30", fontSize = 13.sp) },
                shape = RoundedCornerShape(12.dp),
            )
            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("备注（选填）", fontSize = 13.sp) },
                shape = RoundedCornerShape(12.dp),
                maxLines = 3,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton("取消", { vm.closeCreate() }, Modifier.weight(1f), enabled = !busy)
                PrimaryButton(
                    "创建预约",
                    { vm.createAppointment(date, time, notes) },
                    Modifier.weight(1.4f),
                    busy = busy,
                    enabled = selectedCustomer != null && selectedPet != null && selectedVariants.isNotEmpty(),
                )
            }
        }
    }
}
