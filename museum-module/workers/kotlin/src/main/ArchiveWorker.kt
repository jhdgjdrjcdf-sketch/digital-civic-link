package dcl.museum

import kotlinx.coroutines.*
import kotlinx.coroutines.sync.withPermit
import java.io.File
import java.security.MessageDigest

data class ArchiveTask(val file: File)

suspend fun process(task: ArchiveTask): String = withContext(Dispatchers.IO) {
    require(task.file.isFile) { "Missing file: ${task.file.name}" }
    require(task.file.length() <= 40L * 1024 * 1024) { "File too large: ${task.file.name}" }
    val digest = MessageDigest.getInstance("SHA-256")
    task.file.inputStream().use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            digest.update(buffer, 0, count)
        }
    }
    "${task.file.name}\t${task.file.length()}\t${digest.digest().joinToString("") { "%02x".format(it) }}"
}

fun main(args: Array<String>) = runBlocking {
    val root = File(args.firstOrNull() ?: "archive-inbox")
    if (!root.isDirectory) {
        println("Archive folder not found: ${root.absolutePath}")
        return@runBlocking
    }
    val tasks = root.walkTopDown().filter { it.isFile }.map(::ArchiveTask).toList()
    val semaphore = kotlinx.coroutines.sync.Semaphore(permits = 4)
    val results = tasks.map { task ->
        async {
            semaphore.withPermit {
                runCatching { process(task) }.getOrElse { "ERROR\t${task.file.name}\t${it.message}" }
            }
        }
    }.awaitAll()
    File("archive-manifest.tsv").writeText(results.joinToString("\n", postfix = if (results.isEmpty()) "" else "\n"))
    println("Processed ${results.size} archive files")
}
