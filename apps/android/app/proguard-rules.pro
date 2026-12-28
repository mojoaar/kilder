# Keep kotlinx.serialization serializers used by CacheStore
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class dev.mojoaar.kilder.data.**$$serializer { *; }
-keepclassmembers class dev.mojoaar.kilder.data.** {
    *** Companion;
}
-keepclasseswithmembers class dev.mojoaar.kilder.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}
