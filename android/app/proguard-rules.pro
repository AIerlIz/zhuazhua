# kotlinx.serialization 生成的序列化器通过反射/伴生对象访问，保留相关规则
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class com.zhuazhua.staff.**$$serializer { *; }
-keepclassmembers class com.zhuazhua.staff.** { *** Companion; }
-keepclasseswithmembers class com.zhuazhua.staff.** { kotlinx.serialization.KSerializer serializer(...); }
-dontwarn okhttp3.**
-dontwarn okio.**
