from app.services.bulk_parser import BulkInputParser
from app.services.template_engine import TemplateEngine, extract_variables


def test_template_engine_renders_subject_and_escapes_html() -> None:
    engine = TemplateEngine()
    subject_tpl = "Hello {{name}} from {{company}}"
    html_tpl = "<p>Hi {{name}},</p><script>alert(1)</script><p>Welcome!</p>"

    vars_map = {"name": "Alice <Admin>", "company": "Acme"}
    assert extract_variables(subject_tpl) == ["name", "company"]
    assert engine.render_text(subject_tpl, vars_map) == "Hello Alice <Admin> from Acme"

    rendered_html = engine.render_html(html_tpl, vars_map)
    assert "<script>" not in rendered_html
    assert "Alice &lt;Admin&gt;" in rendered_html


def test_template_engine_detects_missing_variables() -> None:
    engine = TemplateEngine()
    missing = engine.find_missing_variables(
        subject_template="Hi {{name}}",
        body_html="<p>Role: {{role}}</p>",
        body_text="",
        variables={"name": "Bob"},
    )
    assert missing == ["role"]


def test_bulk_parser_handles_csv_pipe_and_json() -> None:
    parser = BulkInputParser()

    csv_text = (
        "email,name,subject,body\n"
        "alice@acme.com,Alice,Sub 1,Body 1\n"
        "bad-email,Bob,Sub 2,Body 2"
    )
    csv_res = parser.parse(csv_text)
    assert len(csv_res.rows) == 1
    assert str(csv_res.rows[0].recipient_email) == "alice@acme.com"
    assert len(csv_res.errors) == 1

    pipe_text = "john@corp.com | John | Custom Title | Custom Body | VIP"
    pipe_res = parser.parse(pipe_text)
    assert len(pipe_res.rows) == 1
    assert pipe_res.rows[0].group_tag == "VIP"
    assert pipe_res.rows[0].subject == "Custom Title"

    json_text = '[{"email": "sara@test.io", "name": "Sara", "subject": "Hi", "body": "Hello"}]'
    json_res = parser.parse(json_text)
    assert len(json_res.rows) == 1
    assert json_res.rows[0].recipient_name == "Sara"
