package com.zhuazhua.staff.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.zhuazhua.staff.ui.theme.Apricot
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDark
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk

@Composable
fun LoginScreen(vm: AppViewModel, initialUrl: String) {
    val busy by vm.authBusy.collectAsStateWithLifecycle()
    val error by vm.authError.collectAsStateWithLifecycle()
    val notice by vm.authNotice.collectAsStateWithLifecycle()

    // 以 initialUrl 为 key：切换服务器后地址输入框随之更新为新服务器地址
    var url by rememberSaveable(initialUrl) { mutableStateOf(initialUrl) }
    var username by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var showPwd by remember { mutableStateOf(false) }

    fun submit() {
        vm.login(url, username, password)
    }

    // imePadding：Android 15+ 全面屏下 adjustResize 不再缩小窗口，键盘弹起后靠它把滚动区压缩到键盘上方，
    // 否则「登录」按钮会被键盘完全挡住且无法滚动到。
    Box(Modifier.fillMaxSize().background(Bg).imePadding()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            // ---- 顶部品牌区 ----
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(TealDark, Color(0xFF1F5E56))))
                    .padding(start = 22.dp, end = 22.dp, top = 54.dp, bottom = 52.dp),
            ) {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .size(46.dp)
                                .clip(RoundedCornerShape(15.dp))
                                .background(Brush.linearGradient(listOf(Color(0xFFF9A55C), Apricot))),
                            contentAlignment = Alignment.Center,
                        ) {
                            PawMark(color = Color.White, modifier = Modifier.size(28.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column {
                            Text("爪爪宠物 · 员工端", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                            Text("门店全角色版", color = Color(0xFFB9D4CE), fontSize = 12.sp)
                        }
                    }
                    Spacer(Modifier.height(22.dp))
                    Text("每天照顾毛孩子的小事，\n都在这里。", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 33.sp)
                    Spacer(Modifier.height(6.dp))
                    Text("预约管理、收银开单、寄养照护、会员核销与库存扫码，一站搞定。", color = Color(0xFFB9D4CE), fontSize = 13.sp, lineHeight = 20.sp)
                }
            }

            // ---- 登录卡片 ----
            Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp).offset(y = (-28).dp)) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(24.dp))
                        .background(Color.White)
                        .border(1.dp, CardBorder, RoundedCornerShape(24.dp))
                        .padding(horizontal = 18.dp, vertical = 20.dp),
                ) {
                    if (notice != null) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(TealSoft)
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                        ) {
                            Text(notice ?: "", color = TealDeep, fontSize = 12.5.sp)
                        }
                        Spacer(Modifier.height(12.dp))
                    }

                    Text("服务器地址", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it; vm.clearAuthError() },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("https://zhuazhua.aierliz.top:8443", color = Color(0xFFA9B4B0), fontSize = 14.sp) },
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next),
                        enabled = !busy,
                    )
                    if (url.trim().startsWith("http://", ignoreCase = true)) {
                        Spacer(Modifier.height(4.dp))
                        Text("当前为 HTTP 非加密连接，仅建议本地测试时使用；正式使用请填写 HTTPS 地址。", color = WarnInk, fontSize = 11.5.sp, lineHeight = 16.sp)
                    }
                    Spacer(Modifier.height(12.dp))

                    Text("员工账号", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it; vm.clearAuthError() },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("用户名", color = Color(0xFFA9B4B0), fontSize = 14.sp) },
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                        enabled = !busy,
                    )
                    Spacer(Modifier.height(12.dp))

                    Text("密码", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it; vm.clearAuthError() },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("登录密码", color = Color(0xFFA9B4B0), fontSize = 14.sp) },
                        shape = RoundedCornerShape(14.dp),
                        visualTransformation = if (showPwd) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            TextButton(onClick = { showPwd = !showPwd }, enabled = !busy) {
                                Text(if (showPwd) "隐藏" else "显示", fontSize = 12.5.sp, color = Teal)
                            }
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { submit() }),
                        enabled = !busy,
                    )

                    if (error != null) {
                        Spacer(Modifier.height(10.dp))
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFFFDE8EC)).padding(horizontal = 12.dp, vertical = 9.dp)) {
                            Text(error ?: "", color = Danger, fontSize = 13.sp, lineHeight = 18.sp)
                        }
                    }

                    Spacer(Modifier.height(18.dp))
                    Button(
                        onClick = { submit() },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = Color.White),
                    ) {
                        if (busy) {
                            CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("登录中…", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        } else {
                            Text("登 录", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        }
                    }

                    Spacer(Modifier.height(14.dp))
                    Text(
                        buildAnnotatedString {
                            append("账号由店长在管理端「设置 → 员工」中创建；忘记密码请联系店长重置。")
                        },
                        color = Muted,
                        fontSize = 12.sp,
                        lineHeight = 18.sp,
                    )
                }
            }

            Column(
                Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 26.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text("按角色显示可用功能：老板/前台/美容师各司其职", color = Muted, fontSize = 11.5.sp)
                Spacer(Modifier.height(3.dp))
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(color = Ink)) { append("爪爪宠物") }
                        append(" · 员工端 v1.2.0")
                    },
                    color = Muted,
                    fontSize = 11.5.sp,
                )
            }
        }
    }
}
