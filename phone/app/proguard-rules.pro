# Preserve Rhino JS engine used by NewPipeExtractor for YouTube n-sig decryption
-dontwarn org.mozilla.javascript.**
-keep class org.mozilla.javascript.** { *; }
-keep class org.schabi.newpipe.extractor.** { *; }
