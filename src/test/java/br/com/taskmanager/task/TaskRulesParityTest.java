package br.com.taskmanager.task;

import br.com.taskmanager.task.domain.Task;
import br.com.taskmanager.task.dto.CreateTaskRequest;
import br.com.taskmanager.task.exception.InvalidTaskException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Executa os casos de src/test/resources/task-rules-cases.json contra as regras
 * da versão web. Os mesmos casos são executados pela versão Android
 * (android-app/test), garantindo que as duas implementações não divergem.
 */
class TaskRulesParityTest {

    private static final LocalDate DATE = LocalDate.of(2025, 3, 10);

    private static JsonNode cases;
    private static ValidatorFactory validatorFactory;
    private static Validator validator;

    @BeforeAll
    static void load() throws IOException {
        try (InputStream input = TaskRulesParityTest.class.getResourceAsStream("/task-rules-cases.json")) {
            cases = new ObjectMapper().readTree(input);
        }
        validatorFactory = Validation.buildDefaultValidatorFactory();
        validator = validatorFactory.getValidator();
    }

    @AfterAll
    static void close() {
        validatorFactory.close();
    }

    @TestFactory
    Stream<DynamicTest> regrasDoTitulo() {
        return each("domainTitle").map(item -> DynamicTest.dynamicTest(describe(item), () -> {
            String input = text(item.get("input"));
            if (item.has("error")) {
                assertThatThrownBy(() -> new Task(input, null, DATE))
                        .isInstanceOf(InvalidTaskException.class)
                        .hasMessage(item.get("error").asText());
            } else {
                assertThat(new Task(input, null, DATE).getTitle()).isEqualTo(text(item.get("expected")));
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> regrasDaDescricao() {
        return each("domainDescription").map(item -> DynamicTest.dynamicTest(describe(item), () -> {
            String input = text(item.get("input"));
            if (item.has("error")) {
                assertThatThrownBy(() -> new Task("Título", input, DATE))
                        .isInstanceOf(InvalidTaskException.class)
                        .hasMessage(item.get("error").asText());
            } else {
                assertThat(new Task("Título", input, DATE).getDescription()).isEqualTo(text(item.get("expected")));
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> validacaoDoCadastro() {
        return each("createRequest").map(item -> DynamicTest.dynamicTest(describe(item), () -> {
            JsonNode request = item.get("request");
            String date = text(request.get("scheduledDate"));
            CreateTaskRequest dto = new CreateTaskRequest(
                    text(request.get("title")),
                    text(request.get("description")),
                    date == null ? null : LocalDate.parse(date));

            Map<String, String> errors = new HashMap<>();
            for (ConstraintViolation<CreateTaskRequest> violation : validator.validate(dto)) {
                errors.put(violation.getPropertyPath().toString(), violation.getMessage());
            }

            Map<String, String> expected = new HashMap<>();
            item.get("errors").fields().forEachRemaining(entry -> expected.put(entry.getKey(), entry.getValue().asText()));
            assertThat(errors).isEqualTo(expected);
        }));
    }

    private static Stream<JsonNode> each(String group) {
        return StreamSupport.stream(cases.get(group).spliterator(), false);
    }

    /** Converte o valor do caso: null, texto ou {"repeat": s, "times": n}. */
    private static String text(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isObject()) {
            return node.get("repeat").asText().repeat(node.get("times").asInt());
        }
        return node.asText();
    }

    private static String describe(JsonNode item) {
        String json = item.toString();
        return json.length() > 90 ? json.substring(0, 90) + "..." : json;
    }
}
