const { withAndroidManifest, withDangerousMod, withMainActivity, withMainApplication } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

const WIDGET_PROVIDER_KT = `package com.geiger.seeker

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews

class GeigerWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (widgetId in appWidgetIds) {
      updateAppWidget(context, appWidgetManager, widgetId)
    }
  }

  companion object {
    const val PREFS_NAME = "geiger_widget_prefs"

    fun updateAppWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val mint = prefs.getString("mint", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263") ?: ""
      val symbol = prefs.getString("symbol", "BONK") ?: "BONK"
      val score = prefs.getInt("score", 12)
      val level = prefs.getString("level", "CLEAN") ?: "CLEAN"
      val priceText = prefs.getString("priceText", "$0.000002") ?: "$0.000002"
      val skrPriceText = prefs.getString("skrPriceText", "$0.0085") ?: "$0.0085"

      val views = RemoteViews(context.packageName, R.layout.geiger_widget_layout)
      views.setTextViewText(R.id.widget_symbol, "GEIGER · $symbol")
      views.setTextViewText(R.id.widget_score, "\${score.toString().padStart(2, '0')}/100 $level")
      views.setTextViewText(R.id.widget_price, "$priceText  |  SKR $skrPriceText")

      val accentColor = when (level.uppercase()) {
        "HAZARD" -> Color.parseColor("#E53935")
        "CAUTION" -> Color.parseColor("#FFB300")
        else -> Color.parseColor("#00C853")
      }
      views.setTextColor(R.id.widget_score, accentColor)

      val deepLink = Intent(Intent.ACTION_VIEW, Uri.parse("geiger-seeker://scan?mint=$mint")).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingIntent = PendingIntent.getActivity(
        context,
        appWidgetId,
        deepLink,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)

      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}
`

const HARDWARE_MODULE_KT = `package com.geiger.seeker

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import kotlin.concurrent.thread
import kotlin.math.exp
import kotlin.math.sin

class GeigerHardwareModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "GeigerHardware"

  @ReactMethod
  fun playGeigerClick(level: String) {
    thread(start = true) {
      try {
        val sampleRate = 22050
        val offsetsMs = when (level.uppercase()) {
          "CLEAN" -> intArrayOf(0)
          "CAUTION" -> intArrayOf(0, 110)
          else -> intArrayOf(0, 55, 105, 160, 220)
        }
        val totalMs = (offsetsMs.maxOrNull() ?: 0) + 45
        val totalSamples = (sampleRate * totalMs) / 1000
        val pcm = ShortArray(totalSamples)
        val freq = if (level.uppercase() == "HAZARD") 2400.0 else 1600.0
        val pulseSamples = (sampleRate * 18) / 1000

        for (offsetMs in offsetsMs) {
          val startIdx = (sampleRate * offsetMs) / 1000
          for (i in 0 until pulseSamples) {
            val idx = startIdx + i
            if (idx >= totalSamples) break
            val t = i.toDouble() / sampleRate.toDouble()
            val env = exp(-t * 220.0)
            val sample = (sin(2.0 * Math.PI * freq * t) * env * 14000.0).toInt()
            val mixed = (pcm[idx].toInt() + sample).coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
            pcm[idx] = mixed.toShort()
          }
        }

        val track = AudioTrack.Builder()
          .setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          )
          .setAudioFormat(
            AudioFormat.Builder()
              .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
              .setSampleRate(sampleRate)
              .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
              .build()
          )
          .setBufferSizeInBytes(pcm.size * 2)
          .setTransferMode(AudioTrack.MODE_STATIC)
          .build()

        track.write(pcm, 0, pcm.size)
        track.play()
        Thread.sleep((totalMs + 40).toLong())
        track.release()
      } catch (_: Throwable) {
        // Ignore audio errors on headless emulators
      }
    }
  }

  @ReactMethod
  fun updateWidget(
    mint: String,
    symbol: String,
    score: Int,
    level: String,
    priceText: String,
    skrPriceText: String
  ) {
    try {
      val prefs = reactContext.getSharedPreferences(GeigerWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
      prefs.edit()
        .putString("mint", mint)
        .putString("symbol", symbol)
        .putInt("score", score)
        .putString("level", level)
        .putString("priceText", priceText)
        .putString("skrPriceText", skrPriceText)
        .apply()

      val manager = AppWidgetManager.getInstance(reactContext)
      val ids = manager.getAppWidgetIds(ComponentName(reactContext, GeigerWidgetProvider::class.java))
      for (id in ids) {
        GeigerWidgetProvider.updateAppWidget(reactContext, manager, id)
      }
    } catch (_: Throwable) {
      // Ignore widget update failures
    }
  }
}
`

const HARDWARE_PACKAGE_KT = `package com.geiger.seeker

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class GeigerHardwarePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(GeigerHardwareModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`

const WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="#121316"
  android:orientation="vertical"
  android:padding="12dp"
  android:gravity="center_vertical">

  <TextView
    android:id="@+id/widget_symbol"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:text="GEIGER · BONK"
    android:textColor="#9CA0AA"
    android:textSize="11sp"
    android:textStyle="bold"
    android:fontFamily="monospace" />

  <TextView
    android:id="@+id/widget_score"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:layout_marginTop="2dp"
    android:text="12/100 CLEAN"
    android:textColor="#00C853"
    android:textSize="18sp"
    android:textStyle="bold"
    android:fontFamily="monospace" />

  <TextView
    android:id="@+id/widget_price"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:layout_marginTop="4dp"
    android:text="$0.000002  |  SKR $0.0085"
    android:textColor="#F8F9FA"
    android:textSize="11sp"
    android:fontFamily="monospace" />

  <TextView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:layout_marginTop="4dp"
    android:text="Powered by CoinGecko · Tap to Scan"
    android:textColor="#FF4D00"
    android:textSize="9sp"
    android:fontFamily="monospace" />
</LinearLayout>
`

const WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="180dp"
  android:minHeight="64dp"
  android:updatePeriodMillis="1800000"
  android:initialLayout="@layout/geiger_widget_layout"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" />
`

module.exports = function withGeigerHardware(config) {
  // 1. Write Kotlin native module, widget provider, and XML resources on prebuild
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const root = modConfig.modRequest.platformProjectRoot
      const ktDir = path.join(root, 'app', 'src', 'main', 'java', 'com', 'geiger', 'seeker')
      const layoutDir = path.join(root, 'app', 'src', 'main', 'res', 'layout')
      const xmlDir = path.join(root, 'app', 'src', 'main', 'res', 'xml')
      fs.mkdirSync(ktDir, { recursive: true })
      fs.mkdirSync(layoutDir, { recursive: true })
      fs.mkdirSync(xmlDir, { recursive: true })
      fs.writeFileSync(path.join(ktDir, 'GeigerWidgetProvider.kt'), WIDGET_PROVIDER_KT, 'utf8')
      fs.writeFileSync(path.join(ktDir, 'GeigerHardwareModule.kt'), HARDWARE_MODULE_KT, 'utf8')
      fs.writeFileSync(path.join(ktDir, 'GeigerHardwarePackage.kt'), HARDWARE_PACKAGE_KT, 'utf8')
      fs.writeFileSync(path.join(layoutDir, 'geiger_widget_layout.xml'), WIDGET_LAYOUT_XML, 'utf8')
      fs.writeFileSync(path.join(xmlDir, 'geiger_widget_info.xml'), WIDGET_INFO_XML, 'utf8')
      return modConfig
    },
  ])

  // 2. Register GeigerHardwarePackage in MainApplication.kt
  config = withMainApplication(config, (modConfig) => {
    const src = modConfig.modResults.contents
    if (!src.includes('GeigerHardwarePackage()')) {
      modConfig.modResults.contents = src.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n          add(GeigerHardwarePackage())',
      )
    }
    return modConfig
  })

  // 3. Intercept Android Share-to-GEIGER (ACTION_SEND text/plain) in MainActivity.kt
  config = withMainActivity(config, (modConfig) => {
    let src = modConfig.modResults.contents
    if (!src.includes('convertShareIntentIfNeeded')) {
      if (!src.includes('import android.content.Intent')) {
        src = src.replace(
          'import android.os.Build',
          'import android.content.Intent\nimport android.net.Uri\nimport android.os.Build',
        )
      }
      src = src.replace('super.onCreate(null)', 'intent = convertShareIntentIfNeeded(intent)\n    super.onCreate(null)')
      src = src.replace(
        'override fun getMainComponentName(): String = "main"',
        `override fun onNewIntent(intent: Intent) {
    super.onNewIntent(convertShareIntentIfNeeded(intent))
  }

  private fun convertShareIntentIfNeeded(src: Intent?): Intent? {
    if (src?.action == Intent.ACTION_SEND && src.type == "text/plain") {
      val shared = src.getStringExtra(Intent.EXTRA_TEXT)?.trim()
      if (!shared.isNullOrEmpty()) {
        return Intent(Intent.ACTION_VIEW, Uri.parse("geiger-seeker://scan?text=" + Uri.encode(shared)))
      }
    }
    return src
  }

  override fun getMainComponentName(): String = "main"`,
      )
      modConfig.modResults.contents = src
    }
    return modConfig
  })

  // 4. Register Home-Screen Widget <receiver> + ACTION_SEND text/plain <intent-filter> in AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0]
    if (!app) return modConfig

    app.receiver = app.receiver || []
    const hasWidget = app.receiver.some((r) => r.$?.['android:name'] === '.GeigerWidgetProvider')
    if (!hasWidget) {
      app.receiver.push({
        $: { 'android:name': '.GeigerWidgetProvider', 'android:exported': 'true' },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
        'meta-data': [
          {
            $: {
              'android:name': 'android.appwidget.provider',
              'android:resource': '@xml/geiger_widget_info',
            },
          },
        ],
      })
    }

    const mainActivity = app.activity?.find((a) => a.$?.['android:name'] === '.MainActivity')
    if (mainActivity) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'] || []
      const hasSend = mainActivity['intent-filter'].some((f) =>
        f.action?.some((act) => act.$?.['android:name'] === 'android.intent.action.SEND'),
      )
      if (!hasSend) {
        mainActivity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'text/plain' } }],
        })
      }
    }

    return modConfig
  })

  return config
}
