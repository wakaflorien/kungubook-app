package app.kungubook.textreader

import android.net.Uri
import android.provider.OpenableColumns
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.StringWriter

/**
 * Reads text and where it sits, for payment screenshots and PDF statements. Everything happens on the phone.
 * Positions are fractions of the page, from its top-left corner.
 */
class TextReaderModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("TextReader")

    /** The lines of text in an image. */
    AsyncFunction("readImage") { uri: Uri ->
      val image = InputImage.fromFilePath(context, uri)
      val sideways = image.rotationDegrees % 180 != 0
      val width = (if (sideways) image.height else image.width).toDouble()
      val height = (if (sideways) image.width else image.height).toDouble()
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        Tasks.await(recognizer.process(image)).textBlocks.flatMap { it.lines }.mapNotNull { line ->
          line.boundingBox?.let {
            word(line.text, it.left / width, it.top / height, it.width() / width, it.height() / height, 0)
          }
        }
      } finally {
        recognizer.close()
      }
    }

    /** The name of a picked file. Its address holds only an ID, such as "document:17". */
    AsyncFunction("fileName") { uri: Uri ->
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    }

    /** The words of a PDF. `locked` when it needs a password, or a different one. */
    AsyncFunction("readPdf") { uri: Uri, password: String? ->
      PDFBoxResourceLoader.init(context)
      val stream = context.contentResolver.openInputStream(uri) ?: throw IllegalArgumentException("Can't open the file")
      try {
        stream.use { input ->
          PDDocument.load(input, password ?: "").use { document ->
            val words = Words()
            words.writeText(document, StringWriter())
            mapOf("locked" to false, "words" to words.found)
          }
        }
      } catch (e: InvalidPasswordException) {
        mapOf("locked" to true, "words" to emptyList<Map<String, Any>>())
      }
    }
  }
}

private fun word(text: String, x: Double, y: Double, w: Double, h: Double, page: Int): Map<String, Any> =
  mapOf("text" to text, "x" to x, "y" to y, "w" to w, "h" to h, "page" to page)

private class Words : PDFTextStripper() {
  val found = mutableListOf<Map<String, Any>>()

  init {
    sortByPosition = true
  }

  override fun writeString(text: String, positions: MutableList<TextPosition>) {
    var current = mutableListOf<TextPosition>()
    fun flush() {
      if (current.isEmpty()) return
      val first = current.first()
      val last = current.last()
      val height = current.maxOf { it.heightDir }
      found += word(
        current.joinToString("") { it.unicode },
        (first.xDirAdj / first.pageWidth).toDouble(),
        ((first.yDirAdj - height) / first.pageHeight).toDouble(),
        ((last.xDirAdj + last.widthDirAdj - first.xDirAdj) / first.pageWidth).toDouble(),
        (height / first.pageHeight).toDouble(),
        currentPageNo - 1,
      )
      current = mutableListOf()
    }
    for (p in positions) if (p.unicode.isBlank()) flush() else current += p
    flush()
  }
}
